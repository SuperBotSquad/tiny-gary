"use client";

import { useTags } from "@/hooks/use-tags";
import { statusLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

export function StatusPill({ status, className }: { status: string; className?: string }) {
  const { colorFor } = useTags();
  const color = colorFor(status, "status_tag");
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1.5 rounded-full border px-2 text-[11px] font-medium whitespace-nowrap",
        className,
      )}
      style={{ borderColor: `${color}66`, background: `${color}1f`, color }}
      data-status={status}
    >
      <span className="size-1.5 rounded-full" style={{ background: color }} />
      {statusLabel(status)}
    </span>
  );
}
