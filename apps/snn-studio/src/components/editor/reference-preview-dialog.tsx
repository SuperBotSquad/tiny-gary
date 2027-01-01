"use client";

import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Paperclip,
} from "lucide-react";
import type { TakeDTO } from "@/lib/types";
import { formatBytes, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MediaPreview } from "@/components/media/media-preview";
import { Textarea } from "@/components/ui/textarea";

interface ReferencePreviewDialogProps {
  take: TakeDTO | null;
  allReferences?: TakeDTO[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectTake?: (take: TakeDTO) => void;
  onToggleActive?: (take: TakeDTO) => void;
  onUpdateNotes?: (take: TakeDTO, notes: string) => void;
}

export function ReferencePreviewDialog({
  take,
  allReferences = [],
  open,
  onOpenChange,
  onSelectTake,
  onToggleActive,
  onUpdateNotes,
}: ReferencePreviewDialogProps) {
  const [localNotes, setLocalNotes] = useState(take?.notes ?? "");

  useEffect(() => {
    setLocalNotes(take?.notes ?? "");
  }, [take?.id, take?.notes]);

  if (!take) return null;

  const currentIndex = allReferences.findIndex((r) => r.id === take.id);
  const prevTake = currentIndex > 0 ? allReferences[currentIndex - 1] : null;
  const nextTake = currentIndex >= 0 && currentIndex < allReferences.length - 1 ? allReferences[currentIndex + 1] : null;

  const handleNotesBlur = () => {
    if (localNotes.trim() !== (take.notes ?? "")) {
      onUpdateNotes?.(take, localNotes.trim());
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl sm:max-w-4xl p-0 overflow-hidden bg-background/98 backdrop-blur-xl border border-border shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <DialogHeader className="flex flex-row items-center justify-between border-b border-border px-4 py-2.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0 pr-4">
            <div className="flex size-7 items-center justify-center rounded-md bg-purple-500/20 text-purple-600 dark:text-purple-300 font-bold font-mono text-xs shrink-0 border border-purple-500/30">
              <Paperclip className="size-3.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 bg-purple-500/10 px-1.5 py-0.2 rounded border border-purple-500/20">
                  Reference Asset • Take #{take.takeNumber}
                </span>
                <span className="text-[10px] font-mono text-muted-foreground uppercase">
                  {take.asset.mediaType}
                </span>
              </div>
              <DialogTitle className="text-sm font-semibold truncate leading-tight mt-0.5 text-foreground">
                {take.asset.name}
              </DialogTitle>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 mr-6">
            {/* Active Toggle */}
            {onToggleActive && (
              <button
                type="button"
                onClick={() => onToggleActive(take)}
                className={cn(
                  "px-2 py-1 rounded text-xs font-semibold border flex items-center gap-1.5 cursor-pointer transition-colors",
                  take.isActive
                    ? "bg-emerald-100 text-emerald-800 border-emerald-500/60 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "bg-muted text-muted-foreground border-border hover:text-foreground",
                )}
                title={take.isActive ? "Active in render (Click to bypass)" : "Bypassed (Click to activate)"}
              >
                <span className={cn("size-2 rounded-full", take.isActive ? "bg-emerald-500" : "bg-slate-400")} />
                <span>{take.isActive ? "Active in Render" : "Bypassed"}</span>
              </button>
            )}

            {/* Open Raw File */}
            <a
              href={take.asset.fileUrl}
              target="_blank"
              rel="noreferrer"
              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex items-center justify-center cursor-pointer"
              title="Open raw file in new tab"
            >
              <ExternalLink className="size-4" />
            </a>

            {/* Prev / Next cycle buttons */}
            {allReferences.length > 1 && onSelectTake && (
              <div className="flex items-center border-l border-border pl-1.5 ml-1 gap-0.5">
                <button
                  type="button"
                  disabled={!prevTake}
                  onClick={() => prevTake && onSelectTake(prevTake)}
                  className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  title="Previous reference asset"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={!nextTake}
                  onClick={() => nextTake && onSelectTake(nextTake)}
                  className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  title="Next reference asset"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            )}
          </div>
        </DialogHeader>

        {/* Media Preview Viewport */}
        <div className="relative flex-1 min-h-[300px] max-h-[58vh] bg-black flex items-center justify-center overflow-hidden">
          {take.asset.mediaType === "audio" ? (
            <div className="w-full max-w-lg p-6 bg-slate-950/90 rounded-xl border border-white/10 m-4 shadow-xl">
              <MediaPreview asset={take.asset} controls={true} autoPlay={false} />
            </div>
          ) : (
            <MediaPreview asset={take.asset} controls={true} autoPlay={false} fit="contain" className="max-h-[58vh]" />
          )}
        </div>

        {/* Footer: Intent Notes + Asset Specs */}
        <div className="border-t border-border bg-card/60 p-3.5 space-y-2 shrink-0">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <span>Why is this included?</span>
              <span className="text-[10px] font-mono text-muted-foreground font-normal">(director notes / intent)</span>
            </label>
            <div className="text-[10px] font-mono text-muted-foreground flex items-center gap-2">
              {take.asset.width && take.asset.height ? (
                <span>{take.asset.width} &times; {take.asset.height}</span>
              ) : null}
              {take.asset.duration ? (
                <span>{formatDuration(take.asset.duration)}</span>
              ) : null}
              {take.asset.fileSize ? (
                <span>{formatBytes(take.asset.fileSize)}</span>
              ) : null}
            </div>
          </div>

          <Textarea
            value={localNotes}
            onChange={(e) => setLocalNotes(e.target.value)}
            onBlur={handleNotesBlur}
            placeholder="e.g. Character expression, lighting reference, camera angle, motion dynamics..."
            className="text-xs min-h-[54px] max-h-[80px] bg-background border-border/80 resize-none"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
