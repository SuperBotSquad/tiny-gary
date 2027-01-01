"use client";

import type { AssetDTO } from "@/lib/types";
import { MediaPool } from "@/components/media/media-pool";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Modal media pool used to bind an asset to a beat (take) or a timeline track (clip). */
export function AssetPicker({
  open,
  onOpenChange,
  projectId,
  onPick,
  title = "Choose an asset",
  description = "Pick from this project's media or the Global Library.",
  mediaTypes,
  pickLabel = "Use",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  onPick: (asset: AssetDTO) => void;
  title?: string;
  description?: string;
  mediaTypes?: Array<"video" | "audio" | "image">;
  pickLabel?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[min(1200px,96vw)] overflow-y-auto sm:max-w-none">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <MediaPool
          projectId={projectId}
          pickMode
          mediaTypes={mediaTypes}
          pickLabel={pickLabel}
          onPick={(a) => {
            onPick(a);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
