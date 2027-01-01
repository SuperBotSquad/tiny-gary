"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Eye,
  Film,
  FlipHorizontal2,
  Image as ImageIcon,
  Maximize2,
  Paperclip,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { BeatDTO, TakeDTO } from "@/lib/types";
import { del, errorMessage, patch, post } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MediaPreview } from "@/components/media/media-preview";

import { getTakeCategory, type TakeCategory } from "@/lib/beat-visual";

export type { TakeCategory } from "@/lib/beat-visual";
export { getTakeCategory } from "@/lib/beat-visual";

export const REFERENCE_ROLES = [
  { value: "ref_character", label: "Character", color: "bg-blue-100 text-blue-800 border-blue-400 dark:bg-blue-950/60 dark:text-blue-300" },
  { value: "ref_style", label: "Style", color: "bg-purple-100 text-purple-800 border-purple-400 dark:bg-purple-950/60 dark:text-purple-300" },
  { value: "ref_motion", label: "Motion", color: "bg-amber-100 text-amber-800 border-amber-400 dark:bg-amber-950/60 dark:text-amber-300" },
  { value: "ref_environment", label: "Environment", color: "bg-emerald-100 text-emerald-800 border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-300" },
  { value: "ref_prop", label: "Prop", color: "bg-rose-100 text-rose-800 border-rose-400 dark:bg-rose-950/60 dark:text-rose-300" },
  { value: "ref_audio", label: "Audio Drive", color: "bg-cyan-100 text-cyan-800 border-cyan-400 dark:bg-cyan-950/60 dark:text-cyan-300" },
] as const;

export function getReferenceRole(take: TakeDTO): { label: string; color: string; value: string } {
  const tag = (take.tag || "").toLowerCase();
  const foundByTag = REFERENCE_ROLES.find((r) => r.value === tag);
  if (foundByTag) return foundByTag;
  const label = (take.label || "").toLowerCase();
  const foundByLabel = REFERENCE_ROLES.find((r) => r.label.toLowerCase() === label);
  if (foundByLabel) return foundByLabel;
  return REFERENCE_ROLES[0];
}

function getStemBadge(take: TakeDTO): { label: string; className: string } {
  const tag = (take.tag || "").toLowerCase();
  const name = ((take.label || "") + " " + (take.asset.name || "")).toLowerCase();
  if (tag.includes("voice") || name.includes("voice") || name.includes("dialogue") || name.includes("narrat")) {
    return { label: "Voice", className: "bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300" };
  }
  if (tag.includes("foley") || name.includes("foley")) {
    return { label: "Foley", className: "bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-300" };
  }
  if (
    tag.includes("music") ||
    tag.includes("bed") ||
    name.includes("music") ||
    name.includes("ambient") ||
    name.includes("drone")
  ) {
    return { label: "Music", className: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" };
  }
  return { label: "SFX", className: "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300" };
}

/**
 * Reference Asset Take Card
 * Supports reference assets with editable "Why is this included?" note and full-size preview
 */
function ReferenceCandidateCard({
  take,
  slotIndex,
  onToggleActive,
  onUpdateNotes,
  onDelete,
  onPreview,
}: {
  take: TakeDTO;
  slotIndex: number;
  onToggleActive: () => void;
  onUpdateNotes: (notes: string) => void;
  onDelete: () => void;
  onPreview: () => void;
}) {
  const [localNotes, setLocalNotes] = useState(take.notes ?? "");
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setLocalNotes(take.notes ?? "");
  }, [take.notes]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const thumbUrl = take.asset.thumbnailUrl || (take.asset.mediaType === "image" ? take.asset.fileUrl : null);

  function toggleAudio(e: React.MouseEvent) {
    e.stopPropagation();
    if (playing) {
      if (audioRef.current) audioRef.current.pause();
      setPlaying(false);
    } else {
      if (audioRef.current) audioRef.current.pause();
      const a = new Audio(take.asset.fileUrl);
      a.onended = () => setPlaying(false);
      void a.play();
      audioRef.current = a;
      setPlaying(true);
    }
  }

  return (
    <div
      className={cn(
        "reference-card relative flex flex-col gap-2 p-2.5 rounded-lg border transition-all bg-card shadow-xs",
        take.isActive
          ? "border-purple-500/60 bg-purple-50/40 dark:bg-purple-950/20 ring-1 ring-purple-500/30"
          : "border-border/80 bg-muted/20 opacity-85",
      )}
    >
      {/* Top Bar: Slot #, Media Type, Active Toggle & Delete */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="inline-flex size-5 items-center justify-center rounded bg-purple-500/20 text-purple-700 dark:text-purple-300 font-bold font-mono text-[10px] shrink-0 border border-purple-500/30">
            #{slotIndex + 1}
          </span>
          <span className="text-[10px] uppercase font-mono font-semibold px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/60">
            {take.asset.mediaType}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Active Toggle Button */}
          <button
            type="button"
            onClick={onToggleActive}
            className={cn(
              "px-1.5 py-0.5 rounded text-[10px] font-semibold border flex items-center gap-1 cursor-pointer transition-colors",
              take.isActive
                ? "bg-emerald-100 text-emerald-800 border-emerald-500/60 dark:bg-emerald-950/60 dark:text-emerald-300"
                : "bg-muted text-muted-foreground border-border hover:text-foreground",
            )}
            title={take.isActive ? "Active in render (Click to bypass)" : "Bypassed (Click to activate)"}
          >
            <span className={cn("size-1.5 rounded-full", take.isActive ? "bg-emerald-500" : "bg-slate-400")} />
            <span>{take.isActive ? "Active" : "Bypassed"}</span>
          </button>

          {/* Delete Button */}
          <button
            type="button"
            onClick={onDelete}
            className="size-5 rounded hover:bg-rose-100 text-muted-foreground hover:text-rose-600 transition-colors flex items-center justify-center cursor-pointer"
            title="Remove reference asset"
          >
            <Trash2 className="size-3" />
          </button>
        </div>
      </div>

      {/* Middle Row: Media Thumbnail (Clickable to preview) + Asset Info */}
      <div className="flex items-start gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onPreview}
          className="group/thumb relative size-14 shrink-0 rounded overflow-hidden bg-slate-950 border border-border/80 flex items-center justify-center cursor-pointer hover:ring-2 hover:ring-purple-500/50 transition-all text-left"
          title="Click to preview reference asset"
        >
          {thumbUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : take.asset.mediaType === "video" ? (
            <div className="flex flex-col items-center justify-center text-slate-500">
              <Film className="size-5 opacity-60" />
            </div>
          ) : take.asset.mediaType === "audio" ? (
            <div className="flex h-full w-full items-center justify-center bg-cyan-950/40 text-cyan-400">
              <Volume2 className="size-5 opacity-80" />
            </div>
          ) : (
            <ImageIcon className="size-5 opacity-60 text-slate-500" />
          )}

          {/* Hover preview overlay */}
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/thumb:opacity-100 flex items-center justify-center transition-opacity">
            <Maximize2 className="size-3.5 text-white drop-shadow" />
          </div>
        </button>

        <div className="flex-1 min-w-0">
          <div className="font-semibold text-foreground text-[11px] truncate leading-tight" title={take.asset.name}>
            {take.asset.name}
          </div>
          <div className="text-[10px] text-muted-foreground font-mono mt-0.5 flex items-center gap-1.5">
            <span className="uppercase">{take.asset.mediaType}</span>
            <span>&bull;</span>
            <span>T{take.takeNumber}</span>
            {take.asset.project && (
              <>
                <span>&bull;</span>
                <span className="truncate max-w-[80px]" title={take.asset.project.title}>
                  {take.asset.project.title}
                </span>
              </>
            )}
          </div>

          <div className="mt-1 flex items-center gap-2">
            <button
              type="button"
              onClick={onPreview}
              className="text-[10px] font-semibold text-purple-600 dark:text-purple-400 hover:text-purple-500 flex items-center gap-1 cursor-pointer"
              title="Preview asset full size"
            >
              <Eye className="size-3" />
              <span>Preview</span>
            </button>
            {take.asset.mediaType === "audio" && (
              <button
                type="button"
                onClick={toggleAudio}
                className="text-[10px] font-semibold text-cyan-600 dark:text-cyan-400 hover:text-cyan-500 flex items-center gap-1 cursor-pointer"
                title={playing ? "Pause" : "Play audio"}
              >
                {playing ? <Pause className="size-3" /> : <Play className="size-3 fill-current" />}
                <span>{playing ? "Pause" : "Play"}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Editable Purpose / Note Input */}
      <div className="space-y-1">
        <label className="text-[10px] font-semibold text-muted-foreground flex items-center justify-between">
          <span>Why is this included?</span>
          <span className="text-[9px] font-mono text-muted-foreground/70">director notes / intent</span>
        </label>
        <Input
          value={localNotes}
          onChange={(e) => setLocalNotes(e.target.value)}
          onBlur={() => {
            if (localNotes.trim() !== (take.notes ?? "")) {
              onUpdateNotes(localNotes.trim());
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.currentTarget.blur();
            }
          }}
          placeholder="e.g. the host's neck posture, tie lighting, camera push-in speed..."
          className="h-6 text-[10px] bg-background border-border/80 px-2 py-0.5 leading-tight"
        />
      </div>
    </div>
  );
}

/**
 * Visual Candidate Card (Zero Bloat, Natural Toggle)
 * Clicking active take unselects it (turns off stage to empty state)
 * Clicking inactive take selects it as active winner with emerald ring
 */
function VisualCandidateCard({
  take,
  format,
  mediaType,
  onToggle,
  onDelete,
  onFlip,
  flipping = false,
}: {
  take: TakeDTO;
  format: "16:9" | "9:16";
  mediaType: "image" | "video";
  onToggle: () => void;
  onDelete: () => void;
  onFlip: () => void;
  flipping?: boolean;
}) {
  const thumbUrl = take.asset.thumbnailUrl || (take.asset.mediaType === "image" ? take.asset.fileUrl : null);

  return (
    <div
      onClick={onToggle}
      className={cn(
        "candidate-card group relative flex flex-col gap-1.5 p-1.5 rounded-md border cursor-pointer transition-all bg-card shadow-xs select-none",
        take.isActive
          ? "border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/20 ring-2 ring-emerald-500/40 shadow-sm"
          : "border-border hover:border-blue-400 hover:shadow-xs",
      )}
      title={`${take.label ?? `Take ${take.takeNumber}`} — Click to ${take.isActive ? "unselect" : "set as active"}`}
    >
      {/* Thumbnail Viewport */}
      <div
        className={cn(
          "candidate-thumb relative w-full overflow-hidden rounded bg-slate-950 flex items-center justify-center",
          format === "9:16" ? "aspect-[9/16]" : "aspect-video",
        )}
      >
        {thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : mediaType === "video" ? (
          <div className="flex h-full w-full items-center justify-center bg-slate-900 text-slate-500">
            <Film className="size-5 opacity-60" />
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-slate-900 text-slate-500">
            <ImageIcon className="size-5 opacity-60" />
          </div>
        )}

        {/* Video play overlay indicator */}
        {mediaType === "video" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-transparent transition-colors">
            <Play className="size-3.5 text-white/90 fill-white/90 drop-shadow" />
          </div>
        )}

        {/* Top-left Take Number Badge */}
        <span className="absolute top-1 left-1 rounded bg-black/80 px-1 py-0.2 text-[9px] font-mono font-bold text-white backdrop-blur-xs">
          T{take.takeNumber}
        </span>

        {/* Video duration badge */}
        {mediaType === "video" && take.asset.duration && (
          <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 text-[8px] font-mono text-zinc-200">
            {take.asset.duration.toFixed(1)}s
          </span>
        )}

        {/* Persisted video-audio mute badge */}
        {mediaType === "video" && take.muted && (
          <span className="absolute bottom-1 left-1 rounded bg-red-600/90 px-1 text-[8px] font-mono text-white flex items-center gap-0.5" title="This take's own audio is muted in previews and the render">
            <VolumeX className="size-2.5" /> muted
          </span>
        )}

        {/* Flip Horizontally → new take (Hover) */}
        <button
          type="button"
          disabled={flipping}
          onClick={(e) => {
            e.stopPropagation();
            onFlip();
          }}
          className="btn-flip-candidate absolute top-1 right-7 size-5 rounded bg-white/90 hover:bg-blue-100 text-slate-500 hover:text-blue-600 border border-border shadow opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer z-10 disabled:cursor-wait disabled:opacity-100"
          title={flipping ? "Rendering flipped copy…" : "Flip horizontally — creates a new candidate take"}
          aria-label="Flip horizontally into a new take"
        >
          <FlipHorizontal2 className={cn("size-3", flipping && "animate-pulse text-blue-600")} />
        </button>

        {/* Top-right Delete Button (Hover) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="btn-delete-candidate absolute top-1 right-1 size-5 rounded bg-white/90 hover:bg-rose-100 text-slate-500 hover:text-rose-600 border border-border shadow opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer z-10"
          title="Remove take from beat"
        >
          <Trash2 className="size-3" />
        </button>
      </div>

      {/* Meta Footer */}
      <div className="flex items-center justify-between text-[11px] leading-tight px-0.5">
        <span className={cn("font-medium truncate", take.isActive && "font-bold text-emerald-700 dark:text-emerald-400")}>
          Take #{take.takeNumber} {take.isActive && "(Active)"}
        </span>
      </div>
    </div>
  );
}

/**
 * Universal Candidate Takes Drawers
 * Renders Start Image, Video, Stop Image, or Multi-Stem Audio Drawers with zero button bloat
 */
export function TakeBin({
  beat,
  openDrawer,
  onCloseDrawer,
  format = "16:9",
  previewTakeId,
  onPreview,
  onPreviewReferenceTake,
  onChanged,
  onAddTake,
  onSelectViewerMode,
}: {
  beat: BeatDTO;
  openDrawer: "start_image" | "video" | "stop_image" | "audio" | "reference" | null;
  onCloseDrawer: () => void;
  format?: "16:9" | "9:16";
  previewTakeId: string | null;
  onPreview: (take: TakeDTO | null) => void;
  onPreviewReferenceTake?: (take: TakeDTO) => void;
  onChanged: () => void;
  onAddTake: (category?: TakeCategory) => void;
  onSelectViewerMode?: (mode: "video" | "start_image" | "stop_image" | "sync" | "audio" | "reference") => void;
}) {
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [flippingId, setFlippingId] = useState<string | null>(null);
  // Take awaiting the operator's confirmation before it is flipped into a new candidate take
  const [flipTarget, setFlipTarget] = useState<TakeDTO | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
    };
  }, []);

  if (!openDrawer) return null;

  async function update(take: TakeDTO, body: Record<string, unknown>) {
    try {
      await patch(`/api/takes/${take.id}`, body);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function handleFlip(take: TakeDTO) {
    setFlippingId(take.id);
    try {
      const created = (await post(`/api/takes/${take.id}/flip`, {})) as TakeDTO;
      toast.success(`Flipped Take #${take.takeNumber} → new Take #${created.takeNumber}`);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setFlippingId(null);
    }
  }

  async function handleToggleTake(take: TakeDTO, category: TakeCategory) {
    if (take.isActive) {
      // Natural Unselect: turn off take -> empty stage
      onPreview(null);
      try {
        await patch(`/api/takes/${take.id}`, { isActive: false });
        toast.info(`Unselected Take #${take.takeNumber}. No active take.`);
        onChanged();
      } catch (err) {
        toast.error(errorMessage(err));
      }
    } else {
      // Natural Select: make active winner
      onPreview(take);
      if (onSelectViewerMode) {
        onSelectViewerMode(category === "video" ? "video" : category === "stop_image" ? "stop_image" : "start_image");
      }
      try {
        const isSingle = category !== "audio" && category !== "reference";
        await patch(`/api/takes/${take.id}`, isSingle ? { isActive: true, rating: "winner" } : { isActive: true });
        toast.success(`Take #${take.takeNumber} selected as active!`);
        onChanged();
      } catch (err) {
        toast.error(errorMessage(err));
      }
    }
  }

  async function deleteTake(t: TakeDTO) {
    if (
      !confirm(
        `Remove ${t.label ?? `Take ${t.takeNumber}`} from this beat? The original asset remains safely in your library.`,
      )
    )
      return;
    try {
      await del(`/api/takes/${t.id}`);
      toast.success("Take removed from beat");
      if (previewTakeId === t.id) onPreview(null);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  function togglePlayAudio(t: TakeDTO) {
    if (playingAudioId === t.id) {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
      }
      setPlayingAudioId(null);
    } else {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
      }
      const audio = new Audio(t.asset.fileUrl);
      audio.volume = Math.min(1, Math.max(0, Math.pow(10, (t.volumeDb ?? 0) / 20)));
      audio.onended = () => setPlayingAudioId(null);
      void audio.play();
      audioPlayerRef.current = audio;
      setPlayingAudioId(t.id);
    }
  }

  // Bucket candidate takes
  const categoryTakes: Record<TakeCategory, TakeDTO[]> = {
    start_image: [],
    stop_image: [],
    video: [],
    audio: [],
    reference: [],
  };
  for (const t of beat.takes) {
    categoryTakes[getTakeCategory(t)].push(t);
  }

  const startImages = categoryTakes.start_image;
  const stopImages = categoryTakes.stop_image;
  const videoTakes = categoryTakes.video;
  const audioTracks = categoryTakes.audio;
  const referenceTakes = categoryTakes.reference;

  const flipTargetKind =
    flipTarget?.tag === "stop_image" ? "stop image" : flipTarget?.asset.mediaType === "video" ? "video" : "start image";

  return (
    <div className="takes-audition-drawer open flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-2.5 transition-all text-xs">
      {/* Flip confirmation: copies the asset as a new, mirrored take; the original is untouched */}
      <Dialog open={flipTarget !== null} onOpenChange={(open) => !open && setFlipTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FlipHorizontal2 className="size-4 text-blue-600" />
              Flip Take #{flipTarget?.takeNumber} horizontally?
            </DialogTitle>
            <DialogDescription>
              This copies the {flipTargetKind} as a new candidate take on this beat, mirrored left-to-right. The original
              take and your current selection are not changed. The new take starts unselected so you can compare them.
              {flipTarget?.asset.mediaType === "video" ? " Re-encoding a video takes a few seconds." : ""}
            </DialogDescription>
          </DialogHeader>
          {flipTarget && (
            <div className="rounded-md overflow-hidden border border-border bg-black aspect-video">
              <MediaPreview asset={flipTarget.asset} controls={false} muted={true} />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFlipTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                const target = flipTarget;
                setFlipTarget(null);
                if (target) void handleFlip(target);
              }}
            >
              <FlipHorizontal2 className="size-3.5" /> Flip into new take
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* --- 1. Start Image Audition Drawer --- */}
      {openDrawer === "start_image" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between border-b border-border/50 pb-1.5">
            <div className="flex items-center gap-1.5">
              <ImageIcon className="size-3.5 text-amber-500" />
              <span className="font-semibold uppercase tracking-wider text-foreground text-[11px]">
                Start Plate Takes (Frame 1 Keyframe)
              </span>
              <span className="text-muted-foreground text-[10px] font-mono">
                ({startImages.length} candidate{startImages.length === 1 ? "" : "s"})
              </span>
            </div>
            <Button
              size="icon-xs"
              variant="ghost"
              className="size-5 text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={onCloseDrawer}
              title="Close drawer"
            >
              <X className="size-3.5" />
            </Button>
          </div>

          <div
            className={cn(
              "grid gap-2",
              format === "9:16"
                ? "grid-cols-[repeat(auto-fill,minmax(85px,1fr))]"
                : "grid-cols-[repeat(auto-fill,minmax(115px,1fr))]",
            )}
          >
            {startImages.map((t) => (
              <VisualCandidateCard
                key={t.id}
                take={t}
                format={format}
                mediaType="image"
                onToggle={() => handleToggleTake(t, "start_image")}
                onDelete={() => deleteTake(t)}
                onFlip={() => setFlipTarget(t)}
                flipping={flippingId === t.id}
              />
            ))}
            {/* Trailing Add Card */}
            <button
              type="button"
              onClick={() => onAddTake("start_image")}
              className={cn(
                "candidate-card-add flex flex-col items-center justify-center gap-1.5 p-3 rounded-md border border-dashed border-border hover:border-amber-500 hover:bg-amber-500/5 text-muted-foreground hover:text-amber-600 dark:hover:text-amber-400 transition-all cursor-pointer",
                format === "9:16" ? "min-h-[120px]" : "min-h-[85px]",
              )}
            >
              <Plus className="size-4" />
              <span className="text-[11px] font-semibold text-center">+ Add Start Plate</span>
            </button>
          </div>
        </div>
      )}

      {/* --- 2. Stop Image Audition Drawer --- */}
      {openDrawer === "stop_image" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between border-b border-border/50 pb-1.5">
            <div className="flex items-center gap-1.5">
              <Square className="size-3.5 text-indigo-500" />
              <span className="font-semibold uppercase tracking-wider text-foreground text-[11px]">
                Stop Plate Takes (Frame N Keyframe)
              </span>
              <span className="text-muted-foreground text-[10px] font-mono">
                ({stopImages.length} candidate{stopImages.length === 1 ? "" : "s"})
              </span>
            </div>
            <Button
              size="icon-xs"
              variant="ghost"
              className="size-5 text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={onCloseDrawer}
              title="Close drawer"
            >
              <X className="size-3.5" />
            </Button>
          </div>

          <div
            className={cn(
              "grid gap-2",
              format === "9:16"
                ? "grid-cols-[repeat(auto-fill,minmax(85px,1fr))]"
                : "grid-cols-[repeat(auto-fill,minmax(115px,1fr))]",
            )}
          >
            {stopImages.map((t) => (
              <VisualCandidateCard
                key={t.id}
                take={t}
                format={format}
                mediaType="image"
                onToggle={() => handleToggleTake(t, "stop_image")}
                onDelete={() => deleteTake(t)}
                onFlip={() => setFlipTarget(t)}
                flipping={flippingId === t.id}
              />
            ))}
            {/* Trailing Add Card */}
            <button
              type="button"
              onClick={() => onAddTake("stop_image")}
              className={cn(
                "candidate-card-add flex flex-col items-center justify-center gap-1.5 p-3 rounded-md border border-dashed border-border hover:border-indigo-500 hover:bg-indigo-500/5 text-muted-foreground hover:text-indigo-600 dark:hover:text-indigo-400 transition-all cursor-pointer",
                format === "9:16" ? "min-h-[120px]" : "min-h-[85px]",
              )}
            >
              <Plus className="size-4" />
              <span className="text-[11px] font-semibold text-center">+ Add Stop Plate</span>
            </button>
          </div>
        </div>
      )}

      {/* --- 3. Video Audition Drawer --- */}
      {openDrawer === "video" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between border-b border-border/50 pb-1.5">
            <div className="flex items-center gap-1.5">
              <Film className="size-3.5 text-blue-500" />
              <span className="font-semibold uppercase tracking-wider text-foreground text-[11px]">
                Video Takes (Generative Renders)
              </span>
              <span className="text-muted-foreground text-[10px] font-mono">
                ({videoTakes.length} candidate{videoTakes.length === 1 ? "" : "s"})
              </span>
            </div>
            <Button
              size="icon-xs"
              variant="ghost"
              className="size-5 text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={onCloseDrawer}
              title="Close drawer"
            >
              <X className="size-3.5" />
            </Button>
          </div>

          <div
            className={cn(
              "grid gap-2",
              format === "9:16"
                ? "grid-cols-[repeat(auto-fill,minmax(85px,1fr))]"
                : "grid-cols-[repeat(auto-fill,minmax(115px,1fr))]",
            )}
          >
            {videoTakes.map((t) => (
              <VisualCandidateCard
                key={t.id}
                take={t}
                format={format}
                mediaType="video"
                onToggle={() => handleToggleTake(t, "video")}
                onDelete={() => deleteTake(t)}
                onFlip={() => setFlipTarget(t)}
                flipping={flippingId === t.id}
              />
            ))}
            {/* Trailing Add Card */}
            <button
              type="button"
              onClick={() => onAddTake("video")}
              className={cn(
                "candidate-card-add flex flex-col items-center justify-center gap-1.5 p-3 rounded-md border border-dashed border-border hover:border-blue-500 hover:bg-blue-500/5 text-muted-foreground hover:text-blue-600 dark:hover:text-blue-400 transition-all cursor-pointer",
                format === "9:16" ? "min-h-[120px]" : "min-h-[85px]",
              )}
            >
              <Plus className="size-4" />
              <span className="text-[11px] font-semibold text-center">+ Add Video</span>
            </button>
          </div>
        </div>
      )}

      {/* --- 4. Audio Stems Drawer --- */}
      {openDrawer === "audio" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between border-b border-border/50 pb-1.5">
            <div className="flex items-center gap-1.5">
              <Volume2 className="size-3.5 text-emerald-500" />
              <span className="font-semibold uppercase tracking-wider text-foreground text-[11px]">
                Attached Audio Files &amp; Stems
              </span>
              <span className="text-muted-foreground text-[10px] font-mono">
                ({audioTracks.filter((t) => t.isActive).length} active / {audioTracks.length} stems)
              </span>
            </div>
            <Button
              size="icon-xs"
              variant="ghost"
              className="size-5 text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={onCloseDrawer}
              title="Close drawer"
            >
              <X className="size-3.5" />
            </Button>
          </div>

          {audioTracks.length === 0 ? (
            <button
              type="button"
              onClick={() => onAddTake("audio")}
              className="flex h-12 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-border hover:border-emerald-500/80 hover:bg-emerald-500/5 text-xs text-muted-foreground hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Add Dialogue, Foley, or Music Cue</span>
            </button>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto studio-scroll pr-1">
              {audioTracks.map((t) => {
                const isPlaying = playingAudioId === t.id;
                const volDb = t.volumeDb ?? 0.0;
                const playPast = Boolean(t.playPastBeat);
                const badge = getStemBadge(t);

                return (
                  <div
                    key={t.id}
                    className={cn(
                      "flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors",
                      t.isActive
                        ? "border-emerald-500/50 bg-emerald-50/50 dark:bg-emerald-950/20 text-foreground"
                        : "border-border/70 bg-card text-muted-foreground opacity-75",
                    )}
                  >
                    {/* Active / Inactive Switch Button */}
                    <button
                      type="button"
                      onClick={() => update(t, { isActive: !t.isActive })}
                      className={cn(
                        "stem-status-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer shrink-0",
                        t.isActive
                          ? "bg-emerald-100/80 text-emerald-800 border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : "bg-muted text-muted-foreground border-border hover:text-foreground",
                      )}
                      title={t.isActive ? "In mix (Click to mute)" : "Muted (Click to include in mix)"}
                    >
                      <span className={cn("size-1.5 rounded-full", t.isActive ? "bg-emerald-500" : "bg-slate-400")} />
                      <span>{t.isActive ? "In Mix" : "Muted"}</span>
                    </button>

                    {/* Solo Audition Play/Pause */}
                    <button
                      type="button"
                      onClick={() => togglePlayAudio(t)}
                      className={cn(
                        "size-5 shrink-0 rounded-full flex items-center justify-center cursor-pointer transition-colors shadow-xs",
                        isPlaying
                          ? "bg-rose-600 text-white"
                          : "bg-emerald-600 hover:bg-emerald-500 text-white",
                      )}
                      title={isPlaying ? "Pause audio stem" : "Play audio stem solo"}
                    >
                      {isPlaying ? <Pause className="size-2.5" /> : <Play className="size-2.5 fill-current ml-0.5" />}
                    </button>

                    {/* Stem Title & Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold text-foreground text-[11px] leading-tight">
                          {t.label ?? t.asset.name}
                        </span>
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider shrink-0",
                            badge.className,
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[9px] text-muted-foreground font-mono">
                        <span>T{t.takeNumber}</span>
                        {t.asset.duration && <span>· {t.asset.duration.toFixed(1)}s</span>}
                      </div>
                    </div>

                    {/* Controls */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {/* Volume input */}
                      <div className="flex items-center text-[10px] font-mono text-muted-foreground">
                        <Input
                          type="number"
                          step="0.5"
                          min="-60"
                          max="24"
                          defaultValue={volDb}
                          onBlur={(e) => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val) && val !== volDb) {
                              void update(t, { volumeDb: val });
                            }
                          }}
                          className="h-5 w-11 px-0.5 text-center font-mono text-[10px] bg-background border-border/80"
                        />
                        <span className="ml-0.5 text-[9px]">dB</span>
                      </div>

                      {/* Boundary Sustained/Cut toggle */}
                      <button
                        type="button"
                        onClick={() => update(t, { playPastBeat: !playPast })}
                        className={cn(
                          "rounded px-1.5 py-0.5 text-[9px] font-medium border cursor-pointer transition-colors",
                          playPast
                            ? "border-amber-500/50 bg-amber-500/20 text-amber-700 dark:text-amber-300 font-semibold"
                            : "border-border bg-muted/40 text-muted-foreground hover:text-foreground",
                        )}
                        title={playPast ? "Sustains full duration past beat cut" : "Stops at beat boundary"}
                      >
                        {playPast ? "Past" : "Cut"}
                      </button>

                      {/* Delete stem */}
                      <button
                        type="button"
                        onClick={() => deleteTake(t)}
                        className="text-muted-foreground hover:text-rose-500 p-1 rounded cursor-pointer transition-colors"
                        title="Remove audio cue"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>
                );
              })}

              <Button
                size="sm"
                variant="outline"
                onClick={() => onAddTake("audio")}
                className="w-full h-7 text-xs font-semibold cursor-pointer border-dashed border-emerald-500/50 hover:bg-emerald-500/5 hover:border-emerald-500 text-foreground"
              >
                <Plus className="size-3 mr-1 text-emerald-600" />
                <span>+ Add Dialogue, Foley, or Music Cue</span>
              </Button>
            </div>
          )}
        </div>
      )}

      {/* --- 5. Reference Assets Drawer --- */}
      {openDrawer === "reference" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between border-b border-border/50 pb-1.5">
            <div className="flex items-center gap-1.5">
              <Paperclip className="size-3.5 text-purple-500" />
              <span className="font-semibold uppercase tracking-wider text-foreground text-[11px]">
                Reference Assets
              </span>
              <span className="text-muted-foreground text-[10px] font-mono">
                ({referenceTakes.filter((t) => t.isActive).length} active / {referenceTakes.length} attached)
              </span>
            </div>
            <Button
              size="icon-xs"
              variant="ghost"
              className="size-5 text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={onCloseDrawer}
              title="Close drawer"
            >
              <X className="size-3.5" />
            </Button>
          </div>

          <div className="grid gap-2.5 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
            {referenceTakes.map((t, idx) => (
              <ReferenceCandidateCard
                key={t.id}
                take={t}
                slotIndex={idx}
                onToggleActive={() => update(t, { isActive: !t.isActive })}
                onUpdateNotes={(notes) => update(t, { notes })}
                onDelete={() => deleteTake(t)}
                onPreview={() => onPreviewReferenceTake?.(t)}
              />
            ))}

            {/* Trailing Add Card (Unlimited) */}
            <button
              type="button"
              onClick={() => onAddTake("reference")}
              className="flex flex-col items-center justify-center gap-1.5 p-4 rounded-lg border border-dashed border-border hover:border-purple-500 hover:bg-purple-500/5 text-muted-foreground hover:text-purple-600 dark:hover:text-purple-400 transition-all cursor-pointer min-h-[140px]"
            >
              <Plus className="size-5 text-purple-500" />
              <span className="text-[11px] font-semibold text-center">+ Add Reference Asset</span>
              <span className="text-[9px] text-muted-foreground/75 text-center">
                Attach character image, style plate, motion guide, or audio cue
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
