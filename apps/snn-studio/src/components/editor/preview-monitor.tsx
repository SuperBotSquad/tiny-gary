"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, Loader2, Pause, Play, SkipBack, SkipForward, Smartphone, Volume2, VolumeX } from "lucide-react";
import { errorMessage } from "@/lib/api";
import type { ClipDTO, TrackDTO, VideoFullDTO } from "@/lib/types";
import { formatTimecode } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SafeZoneOverlay } from "@/components/editor/safe-zone-overlay";
import { HelpTip } from "@/components/studio/help-tip";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

type Mode = "live" | "proxy";

interface Placed {
  clip: ClipDTO;
  track: TrackDTO;
}

function activeAt(items: Placed[], t: number): Placed | null {
  return items.find(({ clip }) => t >= clip.startTime && t < clip.startTime + clip.duration) ?? null;
}

/** Largest box of the given aspect ratio that fits inside the observed container. */
function useFitBox(ratio: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = (width: number, height: number) => {
      if (width <= 0 || height <= 0) return;
      let w = width;
      let h = w / ratio;
      if (h > height) {
        h = height;
        w = h * ratio;
      }
      setSize({ w: Math.max(0, Math.floor(w)), h: Math.max(0, Math.floor(h)) });
    };

    const cs = getComputedStyle(el);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    update(el.clientWidth - padX, el.clientHeight - padY);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cr = entry.contentRect;
        update(cr.width, cr.height);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ratio]);
  return { ref, size };
}

const RATIOS: Record<string, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };

/**
 * Persistent monitor. "Live" mode composes the tracks in-browser from the source media
 * (V1 picture, V2 overlay, A1/A2 audio) following the master clock; "Proxy" mode plays the
 * last rendered preview draft. Both honour byte-range seeking.
 */
export function PreviewMonitor({
  video,
  time,
  playing,
  rate,
  duration,
  fps,
  mode,
  setMode,
  safeZone,
  setSafeZone,
  latestPreviewUrl,
  latestPreviewPoster,
  previewStale = false,
  onRenderPreview,
  onTogglePlay,
  onStep,
  onSeek,
}: {
  video: VideoFullDTO;
  time: number;
  playing: boolean;
  rate: number;
  duration: number;
  fps: number;
  mode: Mode;
  setMode: (m: Mode) => void;
  safeZone: boolean;
  setSafeZone: (v: boolean) => void;
  latestPreviewUrl: string | null;
  latestPreviewPoster?: string | null;
  /** True when the last rendered draft predates the current timeline (or the timeline predates the beats). */
  previewStale?: boolean;
  /** Renders a fresh preview draft of the current timeline and resolves with its URL. */
  onRenderPreview?: () => Promise<string | null>;
  onTogglePlay: () => void;
  onStep: (frames: number) => void;
  onSeek: (t: number) => void;
}) {
  const fit = useFitBox(RATIOS[video.aspectRatio] ?? 16 / 9);
  const videoTracks = useMemo(
    () =>
      video.timelineTracks
        .filter((t) => !t.trackType.startsWith("A") && !t.trackType.toLowerCase().includes("audio"))
        .sort((a, b) => a.order - b.order),
    [video.timelineTracks],
  );

  const audioTracks = useMemo(
    () =>
      video.timelineTracks.filter((t) => t.trackType.startsWith("A") || t.trackType.toLowerCase().includes("audio")),
    [video.timelineTracks],
  );

  const activeVisuals = useMemo(() => {
    return videoTracks
      .map((track) => {
        const placedList = track.clips.map((clip) => ({ clip, track }));
        const active = activeAt(placedList, time);
        return { track, placedList, active };
      })
      .filter((v) => v.active != null);
  }, [videoTracks, time]);

  const allAudios = useMemo(() => {
    const list: Placed[] = [];
    for (const track of audioTracks) {
      for (const clip of track.clips) list.push({ clip, track });
    }
    return list;
  }, [audioTracks]);

  const mediaRefs = useRef(new Map<string, HTMLMediaElement>());
  const proxyRef = useRef<HTMLVideoElement>(null);
  // Tracks whether the V1 clip's media is advancing, so a stalled file cannot freeze the clock forever.
  const hold = useRef<{ clipId: string | null; mediaAt: number; since: number }>({ clipId: null, mediaAt: -1, since: 0 });

  // Monitor-only switch for the video clips' own (baked-in) audio in Live mode. On by default.
  // Persisted muting (which also affects the render) lives on the V1 track mute / clip volume.
  const [videoAudio, setVideoAudio] = useState(true);
  const liveComposition = mode === "live" || !latestPreviewUrl;

  // "Download preview" never hands out a draft that no longer matches what the monitor plays: when the
  // last render is stale it renders a fresh one first, then downloads that.
  const [rendering, setRendering] = useState(false);
  const renderAndDownload = async () => {
    if (!onRenderPreview) return;
    setRendering(true);
    try {
      const url = await onRenderPreview();
      if (url) window.location.assign(`${url}?download=1`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRendering(false);
    }
  };

  // Sync every media element to the master clock.
  useEffect(() => {
    const sync = (el: HTMLMediaElement, clip: ClipDTO, track: TrackDTO, isActive: boolean) => {
      if (!isActive) {
        if (!el.paused) el.pause();
        return;
      }
      const desired = clip.inPoint + (time - clip.startTime);
      if (Math.abs(el.currentTime - desired) > 0.8 || !playing) el.currentTime = Math.max(0, desired);
      const isVideoClipAudio = el instanceof HTMLVideoElement;
      el.muted = track.muted || clip.volume === 0 || (isVideoClipAudio && !videoAudio);
      el.volume = Math.max(0, Math.min(1, clip.volume * track.volume));
      if (playing && rate === 1) {
        if (el.paused) void el.play().catch(() => {});
      } else if (!el.paused) {
        el.pause();
      }
    };
    if (mode === "live" || !latestPreviewUrl) {
      const entries: Array<[Placed, boolean]> = [];
      for (const track of videoTracks) {
        for (const clip of track.clips) {
          const isActive = activeVisuals.some((v) => v.active?.clip.id === clip.id);
          entries.push([{ clip, track }, isActive]);
        }
      }
      for (const p of allAudios) {
        entries.push([p, time >= p.clip.startTime && time < p.clip.startTime + p.clip.duration]);
      }
      for (const [p, active] of entries) {
        const el = mediaRefs.current.get(p.clip.id);
        if (el) sync(el, p.clip, p.track, active);
      }

      // The clock follows the picture, not the other way round. A clip that is slow to start
      // (decode, buffering) must not have its tail cut off because the wall clock ran ahead of it:
      // while the V1 clip is behind the clock, pull the clock back to where the picture really is.
      // Released if the media has ended, errored, or has made no progress for a few seconds.
      const base = playing && rate === 1 ? activeVisuals.find((v) => v.track.id === videoTracks[0]?.id)?.active : null;
      const baseEl = base && base.clip.asset.mediaType !== "image" ? mediaRefs.current.get(base.clip.id) : null;
      if (base && baseEl && !baseEl.ended && !baseEl.error) {
        const mediaTime = base.clip.startTime + (baseEl.currentTime - base.clip.inPoint);
        const lag = time - mediaTime;
        const h = hold.current;
        if (h.clipId !== base.clip.id || baseEl.currentTime !== h.mediaAt) {
          hold.current = { clipId: base.clip.id, mediaAt: baseEl.currentTime, since: performance.now() };
        }
        const stalledMs = performance.now() - hold.current.since;
        if (lag > 0.05 && lag < 0.8 && mediaTime >= base.clip.startTime && stalledMs < 4000) onSeek(mediaTime);
      }
    } else if (proxyRef.current) {
      const el = proxyRef.current;
      if (Math.abs(el.currentTime - time) > 0.8 || !playing) el.currentTime = time;
      if (playing && rate === 1) {
        if (el.paused) void el.play().catch(() => {});
      } else if (!el.paused) el.pause();
    }
  }, [time, playing, rate, mode, latestPreviewUrl, videoTracks, activeVisuals, allAudios, videoAudio, onSeek]);

  const register = (id: string) => (el: HTMLMediaElement | null) => {
    if (el) mediaRefs.current.set(id, el);
    else mediaRefs.current.delete(id);
  };

  const aspectClass = video.aspectRatio === "9:16" ? "aspect-[9/16]" : video.aspectRatio === "1:1" ? "aspect-square" : "aspect-video";

  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-card">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-xs">
        <span className="font-medium">Preview monitor</span>
        <div className="flex items-center gap-0.5 rounded-md bg-muted p-0.5">
          <HelpTip tip="Compose tracks live in the browser from source media">
            <button type="button" className={cn("rounded px-2 py-0.5", mode === "live" ? "bg-background shadow" : "text-muted-foreground")} onClick={() => setMode("live")}>
              Live
            </button>
          </HelpTip>
          <HelpTip tip={latestPreviewUrl ? "Play the last rendered 720p preview draft" : "No preview draft rendered yet"}>
            <button type="button" disabled={!latestPreviewUrl} className={cn("rounded px-2 py-0.5 disabled:opacity-40", mode === "proxy" ? "bg-background shadow" : "text-muted-foreground")} onClick={() => setMode("proxy")}>
              Proxy
            </button>
          </HelpTip>
        </div>
        {mode === "proxy" && latestPreviewUrl && previewStale && (
          <HelpTip tip="This draft was rendered before the latest timeline change, so it no longer matches Live. Switch to Live, or render a fresh draft with the download button.">
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">Stale draft</span>
          </HelpTip>
        )}
        <span className="ml-auto inline-flex items-center gap-1 text-muted-foreground">
          {videoAudio ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5 text-red-400" />} Video audio
          <HelpTip
            tip={
              liveComposition
                ? "Hear the video clips' own (baked-in) audio in the Live monitor. Monitor only — to mute it in the render, mute the V1 track or set the clip volume to 0."
                : "The rendered proxy already has its audio mixed in; switch to Live to toggle the video clips' own audio."
            }
          >
            <span className="inline-flex">
              <Switch checked={videoAudio} onCheckedChange={setVideoAudio} disabled={!liveComposition} aria-label="Toggle the video clips' own audio" />
            </span>
          </HelpTip>
        </span>
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <Smartphone className="size-3.5" /> Safe zone
          <HelpTip tip="Overlay TikTok / Reels / Shorts UI dead zones (9:16) or title-safe guides">
            <span className="inline-flex">
              <Switch checked={safeZone} onCheckedChange={setSafeZone} aria-label="Toggle safe zone overlay" />
            </span>
          </HelpTip>
        </span>
      </div>

      <div ref={fit.ref} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/60 p-3">
        <div className={cn("relative overflow-hidden rounded-md bg-black", aspectClass)} style={{ width: fit.size.w || undefined, height: fit.size.h || undefined }}>
          {mode === "proxy" && latestPreviewUrl ? (
            <video
              ref={proxyRef}
              key={latestPreviewUrl}
              src={latestPreviewUrl}
              poster={latestPreviewPoster ?? undefined}
              onClick={onTogglePlay}
              className="h-full w-full object-contain cursor-pointer"
              playsInline
              preload="auto"
            />
          ) : (
            <>
              {videoTracks.map((track, trackIdx) => {
                const isBase = trackIdx === 0;
                const active = activeVisuals.find((v) => v.track.id === track.id)?.active;
                return track.clips.map((clip) => {
                  const isActive = active?.clip.id === clip.id;
                  if (clip.asset.mediaType === "image") {
                    return (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={clip.id}
                        src={clip.asset.fileUrl}
                        alt=""
                        style={{ opacity: clip.opacity }}
                        className={cn(
                          isBase
                            ? "absolute inset-0 h-full w-full object-contain"
                            : "absolute inset-0 m-auto max-h-full max-w-full object-contain",
                          isActive ? "" : "hidden",
                        )}
                        draggable={false}
                      />
                    );
                  }
                  return (
                    <video
                      key={clip.id}
                      ref={register(clip.id)}
                      src={clip.asset.proxyUrl ?? clip.asset.fileUrl}
                      poster={clip.asset.thumbnailUrl ?? undefined}
                      onClick={onTogglePlay}
                      style={{ opacity: clip.opacity }}
                      className={cn(
                        isBase
                          ? "absolute inset-0 h-full w-full object-contain cursor-pointer"
                          : "absolute inset-0 m-auto max-h-full max-w-full object-contain cursor-pointer",
                        isActive ? "" : "hidden",
                      )}
                      playsInline
                      preload="auto"
                    />
                  );
                });
              })}
              {allAudios.map(({ clip }) => (
                <audio key={clip.id} ref={register(clip.id)} src={clip.asset.fileUrl} preload="auto" />
              ))}
              {activeVisuals.length === 0 && (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                  {video.timelineTracks.every((t) => t.clips.length === 0)
                    ? "Timeline is empty — lay out beats or add clips"
                    : time >= duration - 0.2
                    ? "End of video — press Play or ↺ to replay"
                    : "Gap"}
                </div>
              )}
            </>
          )}
          {safeZone && <SafeZoneOverlay aspectRatio={video.aspectRatio} />}
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-border px-3 py-2">
        <HelpTip tip="Step back one frame" shortcut="←">
          <Button size="icon-sm" variant="ghost" onClick={() => onStep(-1)} aria-label="Step back">
            <SkipBack />
          </Button>
        </HelpTip>
        <HelpTip tip={playing ? "Pause" : "Play"} shortcut="Space">
          <Button size="icon-sm" onClick={onTogglePlay} aria-label={playing ? "Pause" : "Play"}>
            {playing ? <Pause /> : <Play />}
          </Button>
        </HelpTip>
        <HelpTip tip="Step forward one frame" shortcut="→">
          <Button size="icon-sm" variant="ghost" onClick={() => onStep(1)} aria-label="Step forward">
            <SkipForward />
          </Button>
        </HelpTip>
        <span className="font-mono text-sm tabular-nums">
          {formatTimecode(time, fps)} <span className="text-muted-foreground">/ {formatTimecode(duration, fps)}</span>
        </span>
        {rate !== 1 && playing && <span className="rounded bg-muted px-1.5 text-[10px]">{rate > 0 ? `${rate}×` : `◀ ${Math.abs(rate)}×`}</span>}
        <input
          type="range"
          min={0}
          max={Math.max(duration, 0.01)}
          step={1 / fps}
          value={Math.min(time, duration)}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="mx-2 flex-1 accent-[var(--studio-accent)]"
          aria-label="Scrub"
        />
        {previewStale || !latestPreviewUrl ? (
          <HelpTip
            tip={
              latestPreviewUrl
                ? "The last draft was rendered before the timeline changed. This renders a fresh 720p draft of exactly what the Live monitor plays, then downloads it."
                : "Render a 720p draft of exactly what the Live monitor plays, then download it."
            }
          >
            <Button size="sm" variant="outline" disabled={rendering || !onRenderPreview} onClick={() => void renderAndDownload()}>
              {rendering ? <Loader2 className="animate-spin" /> : <Download />} {rendering ? "Rendering…" : "Render & download"}
            </Button>
          </HelpTip>
        ) : (
          <HelpTip tip="Download the latest preview draft (720p). It was rendered from the timeline as it is now.">
            <Button asChild size="sm" variant="outline">
              <a href={`${latestPreviewUrl}?download=1`}>
                <Download /> Preview
              </a>
            </Button>
          </HelpTip>
        )}
      </div>
    </div>
  );
}
