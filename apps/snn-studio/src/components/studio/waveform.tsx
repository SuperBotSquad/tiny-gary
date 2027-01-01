"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";

/** Lightweight SVG waveform rendered from pre-computed peaks (0..1). */
export function Waveform({
  peaks,
  progress,
  className,
  color = "currentColor",
  height = 40,
  onSeek,
}: {
  peaks: number[] | null | undefined;
  /** 0..1 playback progress to highlight. */
  progress?: number;
  className?: string;
  color?: string;
  height?: number;
  onSeek?: (fraction: number) => void;
}) {
  const bars = useMemo(() => {
    if (!peaks || peaks.length === 0) return null;
    const n = peaks.length;
    const w = 1000;
    const bw = w / n;
    return peaks.map((p, i) => {
      const h = Math.max(1.5, p * height);
      return <rect key={i} x={i * bw} y={(height - h) / 2} width={Math.max(0.6, bw * 0.75)} height={h} rx={0.5} />;
    });
  }, [peaks, height]);

  if (!bars) {
    return (
      <div className={cn("flex items-center justify-center text-[10px] text-muted-foreground", className)} style={{ height }}>
        no waveform
      </div>
    );
  }
  const pct = progress != null ? Math.max(0, Math.min(1, progress)) * 100 : null;
  return (
    <div
      className={cn("relative w-full", onSeek && "cursor-pointer", className)}
      style={{ height }}
      onClick={(e) => {
        if (!onSeek) return;
        const r = e.currentTarget.getBoundingClientRect();
        onSeek((e.clientX - r.left) / r.width);
      }}
    >
      <svg viewBox={`0 0 1000 ${height}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" style={{ color, opacity: 0.45 }} fill="currentColor">
        {bars}
      </svg>
      {pct != null && (
        <svg
          viewBox={`0 0 1000 ${height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
          style={{ color, clipPath: `inset(0 ${100 - pct}% 0 0)` }}
          fill="currentColor"
        >
          {bars}
        </svg>
      )}
    </div>
  );
}
