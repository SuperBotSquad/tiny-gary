"use client";

import { X } from "lucide-react";
import { useTags } from "@/hooks/use-tags";
import { cn } from "@/lib/utils";

export function TagBadge({ tag, onRemove, className }: { tag: string; onRemove?: () => void; className?: string }) {
  const { colorFor } = useTags();
  const color = colorFor(tag, "asset_tag");
  return (
    <span
      className={cn("inline-flex h-5 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium", className)}
      style={{ borderColor: `${color}55`, background: `${color}1a`, color }}
    >
      {tag}
      {onRemove && (
        <button type="button" onClick={onRemove} className="rounded-sm opacity-70 hover:opacity-100" aria-label={`Remove tag ${tag}`}>
          <X className="size-3" />
        </button>
      )}
    </span>
  );
}
