"use client";

import { useRef, useState } from "react";
import { FileAudio, FileImage, FileVideo, Pause, Play } from "lucide-react";
import type { AssetDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Waveform } from "@/components/studio/waveform";
import { formatDuration } from "@/lib/format";

export function MediaIcon({ mediaType, className }: { mediaType: string; className?: string }) {
  const Icon = mediaType === "video" ? FileVideo : mediaType === "audio" ? FileAudio : FileImage;
  return <Icon className={className} />;
}

export function mediaSrc(asset: AssetDTO, preferProxy = true): string {
  return preferProxy && asset.proxyUrl ? asset.proxyUrl : asset.fileUrl;
}

/** Renders the right preview for an asset: scrubbable video, image, or playable waveform. */
export function MediaPreview({
  asset,
  className,
  controls = true,
  autoPlay = false,
  muted = false,
  fit = "contain",
}: {
  asset: AssetDTO;
  className?: string;
  controls?: boolean;
  autoPlay?: boolean;
  muted?: boolean;
  fit?: "contain" | "cover";
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  if (asset.mediaType === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={asset.fileUrl}
        alt={asset.name}
        className={cn("h-full w-full", fit === "cover" ? "object-cover" : "object-contain", className)}
        draggable={false}
      />
    );
  }
  if (asset.mediaType === "video") {
    return (
      <video
        key={mediaSrc(asset)}
        src={mediaSrc(asset)}
        className={cn("h-full w-full bg-black", fit === "cover" ? "object-cover" : "object-contain", className)}
        controls={controls}
        autoPlay={autoPlay}
        muted={muted}
        playsInline
        preload="metadata"
        poster={asset.thumbnailUrl ?? undefined}
      />
    );
  }
  return (
    <div className={cn("flex h-full w-full items-center gap-2 px-2", className)}>
      {controls && (
        <button
          type="button"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
          onClick={(e) => {
            e.stopPropagation();
            const el = audioRef.current;
            if (!el) return;
            if (el.paused) void el.play();
            else el.pause();
          }}
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        </button>
      )}
      <Waveform
        peaks={asset.waveform}
        progress={progress}
        color="var(--studio-a1)"
        className="flex-1"
        height={36}
        onSeek={(f) => {
          const el = audioRef.current;
          if (el && Number.isFinite(el.duration)) el.currentTime = f * el.duration;
        }}
      />
      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{formatDuration(asset.duration)}</span>
      <audio
        ref={audioRef}
        src={asset.fileUrl}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration) setProgress(el.currentTime / el.duration);
        }}
      />
    </div>
  );
}
