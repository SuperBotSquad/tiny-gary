"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { BeatDTO, TakeDTO } from "@/lib/types";
import { dbToGain, isAudioStemTake, planBeat, resolveBeatVisual } from "@/lib/beat-visual";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface BeatPlayerProps {
  beat: BeatDTO;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  visualTake?: TakeDTO | null;
  audioTakes?: TakeDTO[];
  className?: string;
  autoPlay?: boolean;
  playing?: boolean;
  onPlayingChange?: (playing: boolean) => void;
  loop?: boolean;
  onLoopChange?: (loop: boolean) => void;
  onExpand?: () => void;
  isExpanded?: boolean;
  stemMutes?: Record<string, boolean>;
  stemVolumes?: Record<string, number>;
  onStemMuteToggle?: (takeId: string) => void;
  onStemVolumeChange?: (takeId: string, vol: number) => void;
  /**
   * Mute the video file's own (baked-in) audio during this beat preview. Defaults to `false`:
   * the video's audio always plays, whether or not audio stems are attached. The operator mutes it
   * explicitly when a stem replaces the dialogue. Omit to let the player manage this state itself.
   */
  videoAudioMuted?: boolean;
  onVideoAudioMutedChange?: (muted: boolean) => void;
}

export function BeatPlayer({
  beat,
  aspectRatio = "16:9",
  visualTake,
  audioTakes,
  className,
  autoPlay = false,
  playing: controlledPlaying,
  onPlayingChange,
  loop = false,
  onLoopChange,
  onExpand,
  isExpanded = false,
  stemMutes = {},
  stemVolumes = {},
  videoAudioMuted: controlledVideoAudioMuted,
  onVideoAudioMutedChange,
}: BeatPlayerProps) {
  // 1. Resolve the visual: the parent may hand us a candidate it is previewing; otherwise the shared rule.
  const activeVisual = useMemo(() => {
    if (visualTake !== undefined) return visualTake;
    return resolveBeatVisual(beat.takes);
  }, [beat.takes, visualTake]);

  // 2. The plan is the same one `from-beats` lays the timeline out with: the stems that play, how long
  //    the beat lasts (its trimmed video, else scripted duration stretched to the first stem) and gains.
  const plan = useMemo(
    () => planBeat(beat, { visual: activeVisual, stems: audioTakes !== undefined ? audioTakes.filter(isAudioStemTake) : undefined }),
    [beat, activeVisual, audioTakes],
  );
  const activeAudios = useMemo(() => plan.stems.map((s) => s.take), [plan]);
  const duration = plan.beatDuration;

  // 4. Playback Clock State
  const [internalPlaying, setInternalPlaying] = useState(autoPlay);
  const playing = controlledPlaying !== undefined ? controlledPlaying : internalPlaying;

  const setPlaying = useCallback(
    (valOrUpdater: boolean | ((p: boolean) => boolean)) => {
      const nextVal = typeof valOrUpdater === "function" ? valOrUpdater(playing) : valOrUpdater;
      if (controlledPlaying === undefined) {
        setInternalPlaying(nextVal);
      }
      onPlayingChange?.(nextVal);
    },
    [playing, controlledPlaying, onPlayingChange],
  );

  const [time, setTimeState] = useState(0);
  const [isLooping, setIsLooping] = useState(loop);
  const [masterMuted, setMasterMuted] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  // The video file's own (baked-in) audio always plays by default, even when audio stems are attached
  // on top of it. The operator mutes it explicitly (e.g. when a stem replaces the video's dialogue).
  // Uncontrolled: start from the take's persisted `muted` flag; a local override tracks the toggle until
  // the parent has saved it and refreshed the beat.
  const [internalVideoAudioMuted, setInternalVideoAudioMuted] = useState<boolean | null>(null);
  const videoAudioMuted = controlledVideoAudioMuted ?? internalVideoAudioMuted ?? Boolean(activeVisual?.muted);
  const hasVideoVisual = activeVisual?.asset.mediaType === "video";
  const videoAudioOn = !masterMuted && !videoAudioMuted;
  const toggleVideoAudio = useCallback(() => {
    const next = !videoAudioMuted;
    if (controlledVideoAudioMuted === undefined) setInternalVideoAudioMuted(next);
    onVideoAudioMutedChange?.(next);
  }, [videoAudioMuted, controlledVideoAudioMuted, onVideoAudioMutedChange]);

  const timeRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());

  // Keep the <video> element's mute state in sync (set on the element directly; React's `muted`
  // prop is only reliably applied at mount).
  const activeVisualId = activeVisual?.id ?? null;
  const activeVisualMuted = Boolean(activeVisual?.muted);
  const activeVisualDb = activeVisual?.volumeDb ?? 0;
  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.muted = !videoAudioOn;
    // Browser media volume tops out at 1.0; positive dB trims only apply in the render.
    videoRef.current.volume = Math.min(1, dbToGain(activeVisualDb));
  }, [videoAudioOn, activeVisualId, activeVisualDb]);
  // A different take, or a saved change to this one, resets the local override to the persisted flag.
  useEffect(() => {
    setInternalVideoAudioMuted(null);
  }, [activeVisualId, activeVisualMuted]);

  const getStemGain = useCallback(
    (take: TakeDTO) => {
      const isMuted = masterMuted || stemMutes[take.id];
      const multiplier = stemVolumes[take.id] ?? 1.0;
      // Same gain the timeline clip gets; browsers cap media volume at 1, the render applies it fully.
      const baseGain = plan.stems.find((s) => s.take.id === take.id)?.gain ?? dbToGain(take.volumeDb);
      return isMuted ? 0 : Math.max(0, Math.min(1, baseGain * multiplier));
    },
    [masterMuted, stemMutes, stemVolumes, plan],
  );

  // Keep volume & mutes in sync without restarting audio
  useEffect(() => {
    activeAudios.forEach((take) => {
      const el = audioRefs.current.get(take.id);
      if (!el) return;
      el.volume = getStemGain(take);
    });
  }, [getStemGain, activeAudios]);

  // Sync loop prop
  useEffect(() => {
    setIsLooping(loop);
  }, [loop]);

  const setTime = useCallback((t: number) => {
    const clamped = Math.max(0, Math.min(duration, t));
    timeRef.current = clamped;
    setTimeState(clamped);
  }, [duration]);

  // Primitive cache keys to avoid effect thrashing on re-renders
  const visualKey = `${activeVisual?.id ?? ""}:${activeVisual?.asset.fileUrl ?? ""}:${activeVisual?.inPoint ?? 0}`;
  const audioKey = activeAudios.map((a) => `${a.id}:${a.asset.fileUrl}:${a.inPoint ?? 0}`).join(",");

  // Start / Pause media elements when playing changes
  useEffect(() => {
    const primaryAudio = activeAudios[0] ? audioRefs.current.get(activeAudios[0].id) : null;
    const videoEl = videoRef.current;

    if (!playing) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;

      // Pause all audio
      audioRefs.current.forEach((el) => {
        if (!el.paused) el.pause();
      });
      // Pause video
      if (videoEl && !videoEl.paused) {
        videoEl.pause();
      }
      return;
    }

    // When starting playback, seek media once to current timeRef
    const startTime = timeRef.current >= duration ? 0 : timeRef.current;
    if (startTime === 0) setTime(0);

    // Safe play helper for video
    if (videoEl && activeVisual?.asset.mediaType === "video") {
      const targetTime = (activeVisual.inPoint ?? 0) + startTime;
      const playVideo = () => {
        try {
          if (Math.abs(videoEl.currentTime - targetTime) > 0.05) {
            videoEl.currentTime = targetTime;
          }
        } catch {}
        void videoEl.play().catch(() => {});
      };
      if (videoEl.readyState >= 1) {
        playVideo();
      } else {
        videoEl.addEventListener("canplay", playVideo, { once: true });
        videoEl.load();
      }
    }

    // Safe play helper for audio
    activeAudios.forEach((take) => {
      const el = audioRefs.current.get(take.id);
      if (el) {
        el.volume = getStemGain(take);
        const targetTime = (take.inPoint ?? 0) + startTime;
        const playAudio = () => {
          try {
            if (Math.abs(el.currentTime - targetTime) > 0.05) {
              el.currentTime = targetTime;
            }
          } catch {}
          void el.play().catch(() => {});
        };
        if (el.readyState >= 1) {
          playAudio();
        } else {
          el.addEventListener("canplay", playAudio, { once: true });
          el.load();
        }
      }
    });

    // Clock tracking loop: reads media time directly instead of jitter-seeking
    let lastWallTime = performance.now();
    let lastUiUpdateTime = 0;

    const tick = () => {
      let currentT = timeRef.current;

      if (primaryAudio && !primaryAudio.paused) {
        currentT = Math.max(0, primaryAudio.currentTime - (activeAudios[0]?.inPoint ?? 0));
      } else if (videoEl && !videoEl.paused && activeVisual?.asset.mediaType === "video") {
        currentT = Math.max(0, videoEl.currentTime - (activeVisual.inPoint ?? 0));
      } else {
        const now = performance.now();
        const dt = (now - lastWallTime) / 1000;
        lastWallTime = now;
        currentT += dt;
      }

      if (currentT >= duration) {
        if (isLooping) {
          // Restart loop
          timeRef.current = 0;
          setTimeState(0);
          if (videoEl && activeVisual?.asset.mediaType === "video") {
            videoEl.currentTime = activeVisual.inPoint ?? 0;
            void videoEl.play().catch(() => {});
          }
          activeAudios.forEach((take) => {
            const el = audioRefs.current.get(take.id);
            if (el) {
              el.currentTime = take.inPoint ?? 0;
              void el.play().catch(() => {});
            }
          });
        } else {
          timeRef.current = duration;
          setTimeState(duration);
          setPlaying(false);
          return;
        }
      } else {
        timeRef.current = currentT;
        // Throttle React state update to ~80ms (12fps) so BeatPlayer doesn't re-render 60x/sec
        const now = performance.now();
        if (now - lastUiUpdateTime > 80) {
          lastUiUpdateTime = now;
          setTimeState(currentT);
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, duration, isLooping, visualKey, audioKey, setTime, setPlaying]);

  const togglePlay = useCallback(() => {
    if (!playing && timeRef.current >= duration) {
      setTime(0);
    }
    setPlaying((p) => !p);
  }, [playing, duration, setTime, setPlaying]);

  const seekToFraction = useCallback(
    (frac: number) => {
      const target = Math.max(0, Math.min(duration, frac * duration));
      setTime(target);

      if (videoRef.current && activeVisual?.asset.mediaType === "video") {
        videoRef.current.currentTime = (activeVisual.inPoint ?? 0) + target;
      }
      activeAudios.forEach((take) => {
        const el = audioRefs.current.get(take.id);
        if (el) el.currentTime = (take.inPoint ?? 0) + target;
      });
    },
    [duration, activeVisual, activeAudios, setTime],
  );

  const handleScrubClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = (e.clientX - rect.left) / rect.width;
    seekToFraction(frac);
  };

  const handleLoopToggle = () => {
    const next = !isLooping;
    setIsLooping(next);
    onLoopChange?.(next);
  };

  // Aspect ratio helper
  const aspectClass =
    aspectRatio === "9:16"
      ? "aspect-[9/16] max-h-80 mx-auto"
      : aspectRatio === "1:1"
        ? "aspect-square max-h-72 mx-auto"
        : "aspect-video";

  const progressPercent = duration > 0 ? (time / duration) * 100 : 0;

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-lg border border-border bg-black group select-none flex flex-col items-center justify-center w-full h-full",
        !className?.includes("w-full") && aspectClass,
        className,
      )}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Visual Canvas (Clean Video or Image - NO CAPTIONS) */}
      {activeVisual ? (
        <div
          onDoubleClick={() => onExpand?.()}
          title={onExpand ? "Double-click to expand to Cinema Theater mode" : undefined}
          className="relative h-full w-full flex items-center justify-center bg-black cursor-pointer"
        >
          {activeVisual.asset.mediaType === "video" ? (
            <video
              ref={videoRef}
              src={activeVisual.asset.proxyUrl ?? activeVisual.asset.fileUrl}
              poster={activeVisual.asset.thumbnailUrl ?? undefined}
              playsInline
              preload="auto"
              /* Plays by default; muted only by the master mute or the explicit video-audio toggle */
              muted={!videoAudioOn}
              className="h-full w-full object-contain"
              onEnded={() => {
                if (!isLooping && activeAudios.length === 0) setPlaying(false);
              }}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activeVisual.asset.fileUrl}
              alt={activeVisual.label ?? "Beat visual"}
              className="h-full w-full object-contain"
              draggable={false}
            />
          )}

          {/* Badge indicator in top-left */}
          <div className="pointer-events-none absolute left-2 top-2 z-10 flex flex-wrap items-center gap-1">
            <span
              className={cn(
                "rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white shadow backdrop-blur-sm",
                activeVisual.asset.mediaType === "video" ? "bg-blue-600/90" : "bg-amber-600/90",
              )}
            >
              {activeVisual.asset.mediaType === "video" ? "Video Take" : "Starter Plate"}
            </span>
            {activeVisual.isActive && (
              <span className="rounded bg-emerald-600/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white shadow backdrop-blur-sm">
                Approved
              </span>
            )}
            {hasVideoVisual && videoAudioMuted && (
              <span className="rounded bg-red-600/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white shadow backdrop-blur-sm flex items-center gap-0.5">
                <VolumeX className="size-2.5" /> Video Muted
              </span>
            )}
            {activeAudios.length > 0 && (
              <span className="rounded bg-black/70 border border-emerald-500/40 px-1.5 py-0.5 text-[9px] font-medium text-emerald-300 shadow backdrop-blur-sm flex items-center gap-0.5">
                <Volume2 className="size-2.5" /> {activeAudios.length} Stem{activeAudios.length > 1 ? "s" : ""}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="flex h-full flex-col items-center justify-center p-4 text-center text-xs text-muted-foreground bg-black">
          <div className="size-6 mb-1 rounded border border-dashed border-border/80 flex items-center justify-center text-muted-foreground/60 text-[10px]">■</div>
          <span className="font-medium text-muted-foreground/90">Black Box</span>
          <span className="text-[10px] text-muted-foreground/60">No visual take approved</span>
        </div>
      )}

      {/* Synchronized Audio Elements (hidden) */}
      {activeAudios.map((take) => (
        <audio
          key={take.id}
          ref={(el) => {
            if (el) {
              audioRefs.current.set(take.id, el);
              el.volume = getStemGain(take);
            } else {
              audioRefs.current.delete(take.id);
            }
          }}
          src={take.asset.fileUrl}
          preload="auto"
        />
      ))}

      {/* Playhead Scrubber Bar */}
      <div
        onClick={handleScrubClick}
        className="absolute inset-x-0 bottom-9 z-30 h-1.5 bg-black/60 cursor-pointer hover:h-2.5 transition-all"
        title="Click to scrub beat time"
      >
        <div
          className="h-full bg-emerald-500 relative transition-[width] duration-75"
          style={{ width: `${progressPercent}%` }}
        >
          <div className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 size-2.5 rounded-full bg-white shadow opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
      </div>

      {/* Bottom Transport Controls Bar */}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 z-30 flex items-center gap-1.5 px-2.5 py-1.5 bg-black/85 backdrop-blur-md border-t border-white/10 text-white transition-opacity duration-200",
          playing || isHovered || isExpanded ? "opacity-100" : "opacity-90 hover:opacity-100",
        )}
      >
        {/* Play / Pause */}
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          className="size-6 text-white hover:bg-white/20 hover:text-white cursor-pointer"
          aria-label={playing ? "Pause beat" : "Play beat"}
        >
          {playing ? <Pause className="size-3.5 fill-current text-emerald-400" /> : <Play className="size-3.5 fill-current text-white" />}
        </Button>

        {/* Reset to 0:00 */}
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={(e) => {
            e.stopPropagation();
            seekToFraction(0);
          }}
          className="size-5 text-white/70 hover:bg-white/20 hover:text-white cursor-pointer"
          aria-label="Restart beat from beginning"
          title="Restart from 0:00"
        >
          <RotateCcw className="size-3" />
        </Button>

        {/* Timecode */}
        <div className="font-mono text-[10px] tracking-tight tabular-nums text-white/80 shrink-0 select-none">
          {time.toFixed(1)}s / {duration.toFixed(1)}s
        </div>

        <div className="flex-1" />

        {/* Mute / unmute the video's own (baked-in) audio */}
        {hasVideoVisual && (
          <Button
            size="icon-xs"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              toggleVideoAudio();
            }}
            className={cn(
              "size-6 cursor-pointer transition-colors",
              videoAudioOn ? "text-blue-400 hover:text-blue-300 hover:bg-white/20" : "text-white/40 hover:text-white hover:bg-white/20",
            )}
            title={
              videoAudioMuted
                ? "Video's own audio is MUTED (saved on this take). Click to unmute it."
                : activeAudios.length > 0
                  ? "Video's own audio is ON (playing together with the stems). Click to mute it — saved on this take."
                  : "Video's own audio is ON. Click to mute it — saved on this take."
            }
            aria-label={videoAudioMuted ? "Unmute the video's own audio" : "Mute the video's own audio"}
            aria-pressed={videoAudioMuted}
          >
            <Film className="size-3" />
          </Button>
        )}

        {/* Loop Toggle */}
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={(e) => {
            e.stopPropagation();
            handleLoopToggle();
          }}
          className={cn(
            "size-6 cursor-pointer transition-colors",
            isLooping ? "text-emerald-400 hover:text-emerald-300 hover:bg-white/20" : "text-white/40 hover:text-white hover:bg-white/20",
          )}
          title={isLooping ? "Loop Beat Enabled" : "Loop Beat Disabled"}
        >
          <Repeat className="size-3" />
        </Button>

        {/* Master Mute Toggle */}
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={(e) => {
            e.stopPropagation();
            setMasterMuted((m) => !m);
          }}
          className={cn(
            "size-6 cursor-pointer transition-colors",
            masterMuted ? "text-red-400 hover:text-red-300 hover:bg-white/20" : "text-white/80 hover:text-white hover:bg-white/20",
          )}
          title={masterMuted ? "Unmute Beat Audio" : "Mute Beat Audio"}
        >
          {masterMuted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}
        </Button>

        {/* Expand / Theater Mode Modal */}
        {onExpand && (
          <Button
            size="icon-xs"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              onExpand();
            }}
            className="size-6 text-white/80 hover:bg-white/20 hover:text-white cursor-pointer ml-0.5"
            title={isExpanded ? "Exit Theater Mode" : "Open Theater Preview & Stem Mixer"}
          >
            {isExpanded ? <Minimize2 className="size-3" /> : <Maximize2 className="size-3" />}
          </Button>
        )}
      </div>
    </div>
  );
}
