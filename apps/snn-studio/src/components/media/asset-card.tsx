"use client";

import { Archive, Check, Trash2 } from "lucide-react";
import type { AssetDTO } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/format";
import { MediaIcon, MediaPreview } from "@/components/media/media-preview";
import { TagBadge } from "@/components/studio/tag-badge";
import { Button } from "@/components/ui/button";

export function AssetCard({
  asset,
  selected,
  onClick,
  onPick,
  onDeleted,
  pickLabel = "Use",
  draggable = true,
}: {
  asset: AssetDTO;
  selected?: boolean;
  onClick?: () => void;
  onPick?: (asset: AssetDTO) => void;
  onDeleted?: () => void;
  pickLabel?: string;
  draggable?: boolean;
}) {
  return (
    <div
      className={cn(
        "asset-card group relative flex flex-col overflow-hidden rounded-lg border bg-card text-left transition-colors",
        selected ? "border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)]/50" : "border-border hover:border-foreground/30",
        asset.isArchived && "opacity-60",
      )}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-snn-asset", asset.id);
        e.dataTransfer.effectAllowed = "move";
      }}
    >
      <button type="button" onClick={onClick} className="aspect-video w-full bg-black/40 relative cursor-pointer" aria-label={`Inspect ${asset.name}`}>
        {asset.mediaType === "audio" ? (
          <div className="flex h-full items-center justify-center px-3 text-[var(--studio-a1)]">
            <MediaPreview asset={asset} controls={false} className="pointer-events-none" />
          </div>
        ) : (asset.mediaType === "video" || asset.mediaType === "image") && asset.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={asset.thumbnailUrl} alt={asset.name} className="pointer-events-none h-full w-full object-cover" draggable={false} />
        ) : (
          <MediaPreview asset={asset} controls={false} muted fit="cover" className="pointer-events-none" />
        )}
      </button>

      {/* Top Left Quick Hover Delete */}
      <div className="absolute left-2 top-2 z-10 opacity-0 transition-opacity group-hover:opacity-100 flex items-center gap-1">
        <button
          type="button"
          title="Permanently delete asset"
          aria-label={`Delete ${asset.name}`}
          onClick={async (e) => {
            e.stopPropagation();
            if (!confirm(`Permanently delete "${asset.name}"? Takes and clips using it will be removed.`)) return;
            try {
              await api(`/api/assets/${asset.id}?hard=true`, { method: "DELETE" });
              toast.success(`Deleted ${asset.name}`);
              onDeleted?.();
            } catch (err) {
              toast.error(errorMessage(err));
            }
          }}
          className="size-6 rounded-md bg-black/80 hover:bg-rose-600 text-white flex items-center justify-center transition-all cursor-pointer shadow-xs border border-white/20"
        >
          <Trash2 className="size-3" />
        </button>
      </div>

      <div className="flex flex-col gap-1 p-2">
        <div className="flex items-center gap-1.5">
          <MediaIcon mediaType={asset.mediaType} className="size-3.5 shrink-0 text-muted-foreground" />
          <button type="button" onClick={onClick} className="truncate text-xs font-medium hover:underline text-left cursor-pointer" title={asset.name}>
            {asset.name}
          </button>
          {asset.isArchived && <Archive className="ml-auto size-3.5 text-muted-foreground" />}
        </div>
        <div className="flex items-center justify-between text-[10px] text-muted-foreground gap-1">
          <span className="truncate">
            {asset.width && asset.height ? `${asset.width}×${asset.height}` : asset.mimeType.split("/")[1]}
            {asset.duration != null ? ` · ${formatDuration(asset.duration)}` : ""}
          </span>
          {asset.project ? (
            <span
              className="rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 px-1 py-px text-[9px] font-medium truncate max-w-[85px] shrink-0"
              title={`Project: ${asset.project.title}`}
            >
              {asset.project.title}
            </span>
          ) : asset.projectId == null ? (
            <span className="rounded bg-muted px-1 py-px shrink-0">global</span>
          ) : null}
        </div>
        {asset.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {asset.tags.slice(0, 3).map((t) => (
              <TagBadge key={t} tag={t} />
            ))}
            {asset.tags.length > 3 && <span className="text-[10px] text-muted-foreground">+{asset.tags.length - 3}</span>}
          </div>
        )}
      </div>
      {onPick && (
        <div className="absolute right-2 top-2 z-10 opacity-0 transition-opacity group-hover:opacity-100">
          <Button size="xs" onClick={() => onPick(asset)} className="cursor-pointer shadow-xs">
            <Check /> {pickLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
