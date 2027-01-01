"use client";

import { useMemo, useRef } from "react";
import { toast } from "sonner";
import { Film, Music, Plus, Trash2, Volume2, VolumeX, ZoomIn, ZoomOut } from "lucide-react";
import type { TrackDTO, VideoFullDTO } from "@/lib/types";
import { getTrackColor, getTrackLabel, isTrackAudio } from "@/lib/types";
import { errorMessage, patch } from "@/lib/api";
import { formatGainDb } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ClipBlock, type ClipPatch } from "@/components/editor/clip-block";
import { HelpTip } from "@/components/studio/help-tip";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const HEADER_W = 176;

export function Timeline({
  video,
  duration,
  time,
  fps,
  pps,
  setPps,
  selectedClipId,
  highlightAssetId,
  onSeek,
  onSelectClip,
  onChanged,
  onAddClip,
  onDeleteClip,
  onAddTrack,
  onDeleteTrack,
}: {
  video: VideoFullDTO;
  duration: number;
  time: number;
  fps: number;
  pps: number;
  setPps: (pps: number) => void;
  selectedClipId: string | null;
  highlightAssetId: string | null;
  onSeek: (t: number) => void;
  onSelectClip: (id: string | null) => void;
  onChanged: () => void;
  onAddClip: (track: TrackDTO) => void;
  onDeleteClip?: (id: string) => void;
  onAddTrack?: (kind: "video" | "audio") => void;
  onDeleteTrack?: (track: TrackDTO) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const visibleDuration = Math.max(duration + 5, 15);
  const width = visibleDuration * pps;

  const ticks = useMemo(() => {
    const step = pps >= 120 ? 0.5 : pps >= 60 ? 1 : pps >= 25 ? 2 : pps >= 12 ? 5 : 10;
    const out: number[] = [];
    for (let t = 0; t <= visibleDuration + 0.0001; t += step) out.push(Math.round(t * 100) / 100);
    return { step, out };
  }, [pps, visibleDuration]);

  function seekFromEvent(e: React.MouseEvent<HTMLElement>) {
    const el = scrollRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left + el.scrollLeft - HEADER_W;
    onSeek(Math.max(0, x / pps));
  }

  async function commitClip(id: string, body: ClipPatch) {
    try {
      await patch(`/api/timeline/clips/${id}`, body);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
      onChanged();
    }
  }

  async function updateTrack(track: TrackDTO, body: Record<string, unknown>) {
    try {
      await patch(`/api/timeline/tracks/${track.id}`, body);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-card">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-xs">
        <span className="font-medium">Filmstrip</span>
        <span className="text-muted-foreground">
          {video.timelineTracks.reduce((n, t) => n + t.clips.length, 0)} clips · {duration.toFixed(2)}s
        </span>
        {(() => {
          if (!selectedClipId || !onDeleteClip) return null;
          const selClip = video.timelineTracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId);
          if (!selClip) return null;
          const hasAudio = selClip.asset.mediaType === "audio" || (selClip.asset.mediaType === "video" && Boolean(selClip.asset.duration));
          return (
            <div className="ml-2 flex items-center gap-2 rounded-md border border-border/80 bg-muted/60 px-2 py-0.5 text-xs">
              <span className="max-w-[140px] truncate font-medium text-foreground">{selClip.name}</span>
              <span className="text-[10px] tabular-nums text-muted-foreground">{selClip.duration.toFixed(1)}s</span>
              {hasAudio && (
                <div className="flex items-center gap-1 border-l border-border/60 pl-1.5">
                  <Volume2 className="size-3 text-muted-foreground" />
                  <Slider
                    value={[Math.round((selClip.volume ?? 1) * 100)]}
                    min={0}
                    max={200}
                    step={5}
                    onValueCommit={(v) => commitClip(selClip.id, { volume: v[0] / 100 })}
                    className="w-14"
                  />
                  <span className="min-w-[36px] font-mono text-[9px] text-muted-foreground">
                    {formatGainDb(selClip.volume ?? 1)}
                  </span>
                </div>
              )}
              <Button
                size="icon-xs"
                variant="destructive"
                className="h-4.5 w-4.5"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteClip(selClip.id);
                }}
                title="Delete selected clip (Delete / Backspace)"
                aria-label="Delete selected clip"
              >
                <Trash2 className="size-3" />
              </Button>
            </div>
          );
        })()}
        {onAddTrack && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="xs" variant="outline" className="h-6 gap-1 px-2 text-[11px]">
                <Plus className="size-3" />
                <span>Track</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={() => onAddTrack("video")}>
                <Film className="mr-2 size-3.5 text-blue-400" />
                <span>Add Video Track</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAddTrack("audio")}>
                <Music className="mr-2 size-3.5 text-emerald-400" />
                <span>Add Audio Track</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <div className="ml-auto flex items-center gap-1">
          <HelpTip tip="Zoom out">
            <Button size="icon-xs" variant="ghost" onClick={() => setPps(Math.max(6, pps / 1.5))} aria-label="Zoom out">
              <ZoomOut />
            </Button>
          </HelpTip>
          <span className="w-14 text-center tabular-nums text-muted-foreground">{Math.round(pps)} px/s</span>
          <HelpTip tip="Zoom in">
            <Button size="icon-xs" variant="ghost" onClick={() => setPps(Math.min(400, pps * 1.5))} aria-label="Zoom in">
              <ZoomIn />
            </Button>
          </HelpTip>
        </div>
      </div>

      <div ref={scrollRef} className="studio-scroll relative flex-1 overflow-auto" onClick={() => onSelectClip(null)}>
        <div className="relative" style={{ width: width + HEADER_W, minWidth: "100%" }}>
          {/* Ruler */}
          <div className="sticky top-0 z-30 flex h-7 border-b border-border bg-card/95 backdrop-blur">
            <div className="sticky left-0 z-40 w-[176px] shrink-0 border-r border-border bg-card px-2 text-[10px] leading-7 text-muted-foreground">frames @ {fps} fps</div>
            <div className="relative h-full flex-1 cursor-pointer" onClick={seekFromEvent} style={{ width }}>
              {ticks.out.map((t) => (
                <div key={t} className="absolute top-0 h-full border-l border-border/70" style={{ left: t * pps }}>
                  <span className="absolute left-1 top-0.5 text-[10px] tabular-nums text-muted-foreground">
                    {Number.isInteger(t) ? `${t}s` : t.toFixed(1)}
                  </span>
                  {ticks.step >= 1 &&
                    pps >= 60 &&
                    Array.from({ length: Math.floor(ticks.step * 4) - 1 }, (_, i) => (
                      <span key={i} className="absolute bottom-0 h-1.5 border-l border-border/50" style={{ left: ((i + 1) * pps) / 4 }} />
                    ))}
                </div>
              ))}
            </div>
          </div>

          {/* Tracks */}
          {video.timelineTracks.map((track) => {
            const color = getTrackColor(track.trackType);
            const isAudio = isTrackAudio(track.trackType);
            const isCoreTrack = track.trackType === "V1_MAIN_VIDEO" || track.trackType === "A1_DIALOGUE";
            return (
              <div key={track.id} className="flex border-b border-border/60" style={{ height: isAudio ? 56 : 64 }}>
                <div className="sticky left-0 z-20 flex w-[176px] shrink-0 flex-col justify-between border-r border-border bg-card px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex h-4 min-w-6 items-center justify-center rounded px-1 text-[10px] font-bold text-black" style={{ background: color }}>
                      {getTrackLabel(track.trackType)}
                    </span>
                    <span className="truncate text-xs font-medium" title={track.name}>
                      {track.name}
                    </span>
                    <HelpTip tip="Place an asset from the media pool at the playhead">
                      <Button size="icon-xs" variant="ghost" className="ml-auto" onClick={() => onAddClip(track)} aria-label={`Add clip to ${track.name}`}>
                        <Plus />
                      </Button>
                    </HelpTip>
                    {!isCoreTrack && onDeleteTrack && (
                      <HelpTip tip={`Delete track ${track.name}`}>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => onDeleteTrack(track)}
                          aria-label={`Delete ${track.name}`}
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </HelpTip>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <HelpTip tip={track.muted ? "Unmute track" : "Mute track"}>
                      <button type="button" className={cn("text-muted-foreground hover:text-foreground", track.muted && "text-red-400")} onClick={() => updateTrack(track, { muted: !track.muted })} aria-label="Toggle mute">
                        {track.muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
                      </button>
                    </HelpTip>
                    <HelpTip tip={`Track volume ${formatGainDb(track.volume)} (${Math.round(track.volume * 100)}%)`}>
                      <div className="flex flex-1 items-center gap-1">
                        <Slider
                          value={[Math.round(track.volume * 100)]}
                          min={0}
                          max={200}
                          step={5}
                          onValueCommit={(v) => updateTrack(track, { volume: v[0] / 100 })}
                          className="w-full"
                        />
                        <span className="min-w-[40px] text-right font-mono text-[9px] text-muted-foreground">
                          {formatGainDb(track.volume)}
                        </span>
                      </div>
                    </HelpTip>
                  </div>
                </div>
                <div
                  className="timeline-grid relative flex-1"
                  style={{ width, backgroundSize: `${pps}px 100%` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectClip(null);
                    seekFromEvent(e);
                  }}
                >
                  {(() => {
                    const sorted = [...track.clips].sort((a, b) => a.startTime - b.startTime);
                    return sorted.map((clip, idx) => {
                      const prev = idx > 0 ? sorted[idx - 1] : null;
                      const next = idx < sorted.length - 1 ? sorted[idx + 1] : null;
                      const minStartTime = prev ? prev.startTime + prev.duration : 0;
                      const maxEndTime = next ? next.startTime : undefined;
                      return (
                        <ClipBlock
                          key={clip.id}
                          clip={clip}
                          pps={pps}
                          fps={fps}
                          selected={selectedClipId === clip.id}
                          highlighted={highlightAssetId === clip.assetId}
                          color={color}
                          minStartTime={minStartTime}
                          maxEndTime={maxEndTime}
                          onSelect={() => onSelectClip(clip.id)}
                          onCommit={(body) => commitClip(clip.id, body)}
                          onDelete={() => onDeleteClip?.(clip.id)}
                        />
                      );
                    });
                  })()}
                  {track.clips.length === 0 && (
                    <div className="pointer-events-none absolute inset-0 flex items-center px-3 text-[11px] text-muted-foreground/70">
                      Empty — press + to place {isAudio ? "audio" : "video / images"} here
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Playhead */}
          <div className="pointer-events-none absolute bottom-0 top-0 z-30 w-px bg-[var(--studio-accent)]" style={{ left: HEADER_W + time * pps }}>
            <div className="absolute -left-1.5 top-0 size-3 rotate-45 bg-[var(--studio-accent)]" />
          </div>
        </div>
      </div>
    </div>
  );
}
