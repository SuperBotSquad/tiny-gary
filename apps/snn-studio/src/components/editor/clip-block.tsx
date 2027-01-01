"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileImage, FileVideo, Music, Trash2, Volume2 } from "lucide-react";
import type { ClipDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Waveform } from "@/components/studio/waveform";

export interface ClipPatch {
  startTime?: number;
  duration?: number;
  inPoint?: number;
  outPoint?: number;
  volume?: number;
  opacity?: number;
}

const MIN_DUR = 0.1;

/**
 * A clip on the filmstrip. Drag the body to move, drag the edges to trim.
 * Changes are applied optimistically and committed with one PATCH on release.
 */
export function ClipBlock({
  clip,
  pps,
  fps,
  selected,
  highlighted,
  color,
  minStartTime,
  maxEndTime,
  onSelect,
  onCommit,
  onDelete,
}: {
  clip: ClipDTO;
  pps: number;
  fps: number;
  selected: boolean;
  highlighted?: boolean;
  color: string;
  minStartTime?: number;
  maxEndTime?: number;
  onSelect: () => void;
  onCommit: (patch: ClipPatch) => Promise<void> | void;
  onDelete?: () => void;
}) {
  const [local, setLocal] = useState({ startTime: clip.startTime, duration: clip.duration, inPoint: clip.inPoint, outPoint: clip.outPoint });
  const drag = useRef<{ mode: "move" | "left" | "right"; x0: number; orig: typeof local } | null>(null);

  useEffect(() => {
    setLocal({ startTime: clip.startTime, duration: clip.duration, inPoint: clip.inPoint, outPoint: clip.outPoint });
  }, [clip.startTime, clip.duration, clip.inPoint, clip.outPoint, clip.updatedAt]);

  const isImage = clip.asset.mediaType === "image";
  const srcDur = clip.asset.duration;
  const snap = (s: number) => Math.round(s * fps) / fps;

  function begin(mode: "move" | "left" | "right", e: React.PointerEvent) {
    e.stopPropagation();
    onSelect();
    drag.current = { mode, x0: e.clientX, orig: { ...local } };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const ds = snap((e.clientX - d.x0) / pps);
    const o = d.orig;
    const lowerBound = Math.max(0, minStartTime ?? 0);
    const upperBound = maxEndTime ?? Infinity;

    if (d.mode === "move") {
      const maxStart = upperBound === Infinity ? Infinity : Math.max(lowerBound, upperBound - o.duration);
      const rawStart = snap(o.startTime + ds);
      const clampedStart = Math.min(maxStart, Math.max(lowerBound, rawStart));
      setLocal({ ...o, startTime: clampedStart });
    } else if (d.mode === "left") {
      const minSourceStart = isImage ? 0 : Math.max(0, o.startTime - o.inPoint);
      const effectiveMinStart = Math.max(lowerBound, minSourceStart);
      const maxStart = o.startTime + o.duration - MIN_DUR;
      const ns = Math.min(maxStart, Math.max(effectiveMinStart, snap(o.startTime + ds)));
      const delta = ns - o.startTime;
      const newDur = o.duration - delta;
      setLocal({
        startTime: ns,
        duration: newDur,
        inPoint: isImage ? 0 : o.inPoint + delta,
        outPoint: isImage ? newDur : o.outPoint,
      });
    } else {
      let nd = Math.max(MIN_DUR, snap(o.duration + ds));
      if (!isImage && srcDur != null) nd = Math.min(nd, srcDur - o.inPoint);
      if (upperBound !== Infinity) nd = Math.min(nd, upperBound - o.startTime);
      setLocal({ ...o, duration: nd, outPoint: isImage ? nd : o.inPoint + nd });
    }
  }
  function end(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    if (!d) return;
    const changed = local.startTime !== d.orig.startTime || local.duration !== d.orig.duration || local.inPoint !== d.orig.inPoint;
    if (changed) void onCommit({ startTime: local.startTime, duration: local.duration, inPoint: local.inPoint, outPoint: local.outPoint });
  }

  const isAudio = clip.asset.mediaType === "audio";
  const peaks = useMemo(() => {
    const wf = clip.asset.waveform;
    if (!wf || !srcDur) return null;
    const a = Math.floor((local.inPoint / srcDur) * wf.length);
    const b = Math.ceil(((local.inPoint + local.duration) / srcDur) * wf.length);
    return wf.slice(Math.max(0, a), Math.min(wf.length, Math.max(a + 1, b)));
  }, [clip.asset.waveform, srcDur, local.inPoint, local.duration]);

  const Icon = isAudio ? (clip.asset.tags.includes("music") ? Music : Volume2) : isImage ? FileImage : FileVideo;

  return (
    <div
      className={cn(
        "absolute top-1 bottom-1 select-none overflow-hidden rounded-md border text-[11px] shadow-sm",
        selected ? "z-20 border-white ring-2 ring-white/60" : highlighted ? "z-10 border-[var(--studio-accent)]" : "border-black/40",
      )}
      style={{ left: local.startTime * pps, width: Math.max(6, local.duration * pps), background: `color-mix(in oklch, ${color} 55%, black)` }}
      onPointerDown={(e) => begin("move", e)}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      title={`${clip.name} · ${local.startTime.toFixed(2)}s → ${(local.startTime + local.duration).toFixed(2)}s (in ${local.inPoint.toFixed(2)}s)`}
    >
      {isAudio && peaks && (
        <div className="absolute inset-0 px-0.5 text-white/80">
          <Waveform peaks={peaks} height={44} color="currentColor" className="h-full" />
        </div>
      )}
      {!isAudio && (clip.asset.mediaType === "image" ? clip.asset.fileUrl : clip.asset.thumbnailUrl) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={clip.asset.mediaType === "image" ? clip.asset.fileUrl : clip.asset.thumbnailUrl!}
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50"
          draggable={false}
        />
      )}
      <div className="relative flex h-full items-start gap-1 px-1.5 py-1">
        <Icon className="mt-px size-3 shrink-0 opacity-80" />
        <span className="truncate font-medium text-white drop-shadow">{clip.name}</span>
        <span className="ml-auto shrink-0 tabular-nums text-white/70">{local.duration.toFixed(1)}s</span>
        {selected && onDelete && (
          <button
            type="button"
            className="z-30 ml-1 rounded p-0.5 text-white/80 transition-colors hover:bg-red-600 hover:text-white"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            title="Delete clip from timeline (Delete or Backspace)"
            aria-label="Delete clip"
          >
            <Trash2 className="size-3" />
          </button>
        )}
      </div>
      <div className="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-white/0 hover:bg-white/30" onPointerDown={(e) => begin("left", e)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
      <div className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-white/0 hover:bg-white/30" onPointerDown={(e) => begin("right", e)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
    </div>
  );
}
