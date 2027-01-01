"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardPaste,
  Columns2,
  Columns3,
  Columns4,
  FoldVertical,
  Play,
  Plus,
  RectangleHorizontal,
  Rows3,
  Search,
  ShieldAlert,
  Smartphone,
} from "lucide-react";
import type { BeatDTO, VideoFullDTO } from "@/lib/types";
import { errorMessage, patch, post } from "@/lib/api";
import { BeatCard } from "@/components/editor/beat-card";
import type { TakeCategory } from "@/components/editor/take-bin";
import { EmptyState } from "@/components/studio/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function FlowView({
  video,
  selectedBeatId,
  onSelectBeat,
  onChanged,
  onPasteScript,
  onAddTake,
  onFlag,
  onPreview,
}: {
  video: VideoFullDTO;
  selectedBeatId: string | null;
  onSelectBeat: (id: string) => void;
  onChanged: () => void;
  onPasteScript: () => void;
  onAddTake: (beat: BeatDTO, category?: TakeCategory) => void;
  onFlag: (beat: BeatDTO) => void;
  onPreview?: () => void;
}) {
  const [previewingBeatId, setPreviewingBeatId] = useState<string | null>(null);

  // Flow Controls Bar States
  const initialFormat = video.aspectRatio === "9:16" ? "9:16" : "16:9";
  const [format, setFormat] = useState<"16:9" | "9:16">(initialFormat);
  const [safeZone, setSafeZone] = useState(false);
  const [columns, setColumns] = useState<2 | 3 | 4>(initialFormat === "9:16" ? 4 : 3);
  const [filterQuery, setFilterQuery] = useState("");
  const [allScriptsExpanded, setAllScriptsExpanded] = useState(false);
  const [closeDrawersSignal, setCloseDrawersSignal] = useState(0);

  async function handleSetFormat(newFormat: "16:9" | "9:16") {
    setFormat(newFormat);
    setColumns(newFormat === "9:16" ? 4 : 3);
    try {
      await patch(`/api/videos/${video.id}`, { aspectRatio: newFormat });
      toast.success(`Switched project format to ${newFormat === "9:16" ? "9:16 Vertical Short" : "16:9 Landscape"}`);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function addBeat(order?: number) {
    try {
      await post(`/api/videos/${video.id}/beats`, order !== undefined ? { order } : {});
      toast.success("Added new blank beat!");
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  // Live filter beats by title, dialogue, character, or asset notes
  const filteredBeats = useMemo(() => {
    if (!filterQuery.trim()) return video.beats;
    const q = filterQuery.toLowerCase();
    return video.beats.filter((b) => {
      return (
        (b.title && b.title.toLowerCase().includes(q)) ||
        (b.scriptText && b.scriptText.toLowerCase().includes(q)) ||
        (b.directorNotes && b.directorNotes.toLowerCase().includes(q)) ||
        (b.character && b.character.toLowerCase().includes(q)) ||
        b.takes.some((t) => t.label?.toLowerCase().includes(q) || t.asset.name.toLowerCase().includes(q))
      );
    });
  }, [video.beats, filterQuery]);

  if (video.beats.length === 0) {
    return (
      <EmptyState
        icon={Rows3}
        title="No beats yet"
        description="Paste a script to auto-split it into beats, or add beats one at a time. Each beat holds its dialogue, a take bin of candidate visuals/voices, and approval state."
        action={
          <div className="flex gap-2">
            <Button onClick={onPasteScript}>
              <ClipboardPaste /> Paste Script & Auto-Split
            </Button>
            <Button variant="outline" onClick={() => addBeat()}>
              <Plus /> Add beat
            </Button>
          </div>
        }
        className="min-h-[50vh]"
      />
    );
  }

  const approved = video.beats.filter((b) => b.status === "approved").length;
  const inReview = video.beats.filter((b) => b.status === "review").length;
  const retakes = video.beats.filter((b) => b.status === "needs_retake").length;
  const totalDuration = video.beats.reduce((s, b) => s + b.duration, 0);

  const gridClass =
    columns === 2
      ? "grid grid-cols-1 md:grid-cols-2 gap-4"
      : columns === 4
      ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3.5"
      : "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4";

  return (
    <div className={cn("space-y-3 min-w-0 pb-12", format === "9:16" && "format-9-16")}>
      {/* Top Editorial Status Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground px-1">
        <span>
          <strong className="text-foreground">{video.beats.length} beats</strong> · {approved} approved
          {inReview ? ` · ${inReview} in review` : ""}
          {retakes ? ` · ${retakes} need retake` : ""} · ~{totalDuration.toFixed(1)}s total scripted
        </span>
        {onPreview && (
          <Button size="sm" variant="default" onClick={onPreview} className="h-7 gap-1.5 font-medium shadow-xs">
            <Play className="size-3.5 fill-current" /> Preview Whole Video
          </Button>
        )}
      </div>

      {/* --- Flow Controls Bar (The "Beat Menu Thing") --- */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card p-2 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          {/* Format Switcher (16:9 vs 9:16) */}
          <div className="inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5 text-xs font-medium">
            <button
              type="button"
              id="btnFormat169"
              onClick={() => handleSetFormat("16:9")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-all cursor-pointer",
                format === "16:9"
                  ? "bg-card text-primary font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
              title="16:9 Landscape Widescreen"
            >
              <RectangleHorizontal className="size-3.5" />
              <span>16:9 Landscape</span>
            </button>
            <button
              type="button"
              id="btnFormat916"
              onClick={() => handleSetFormat("9:16")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-all cursor-pointer",
                format === "9:16"
                  ? "bg-card text-primary font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
              title="9:16 Mobile Short (YouTube Shorts / Reels / TikTok)"
            >
              <Smartphone className="size-3.5" />
              <span>9:16 Short</span>
            </button>
          </div>

          {/* Safe Zone Overlay Toggle (Visible in 9:16 mode) */}
          {format === "9:16" && (
            <Button
              size="sm"
              id="btnSafeZoneToggle"
              variant={safeZone ? "default" : "outline"}
              onClick={() => {
                const next = !safeZone;
                setSafeZone(next);
                toast.info(next ? "Mobile UI Safe Zones: ON" : "Mobile UI Safe Zones: OFF");
              }}
              className={cn(
                "h-7 gap-1.5 text-xs font-medium transition-colors cursor-pointer",
                safeZone
                  ? "bg-rose-600 hover:bg-rose-500 text-white border-rose-600"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
              title="Toggle YouTube Shorts / TikTok UI Safe Zones"
            >
              <ShieldAlert className="size-3.5" />
              <span id="txtSafeZone">{safeZone ? "Safe Zones: On" : "Safe Zones: Off"}</span>
            </Button>
          )}

          {/* Filmstrip Column Density (2, 3, 4 Cols) */}
          <div className="inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5 text-xs font-medium">
            <button
              type="button"
              id="btnCol2"
              onClick={() => setColumns(2)}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-1 transition-all cursor-pointer",
                columns === 2 ? "bg-card text-primary font-semibold shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
              title="2 Columns"
            >
              <Columns2 className="size-3.5" />
              <span>2 Cols</span>
            </button>
            <button
              type="button"
              id="btnCol3"
              onClick={() => setColumns(3)}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-1 transition-all cursor-pointer",
                columns === 3 ? "bg-card text-primary font-semibold shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
              title="3 Columns"
            >
              <Columns3 className="size-3.5" />
              <span>3 Cols</span>
            </button>
            <button
              type="button"
              id="btnCol4"
              onClick={() => setColumns(4)}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-1 transition-all cursor-pointer",
                columns === 4 ? "bg-card text-primary font-semibold shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
              title="4 Columns"
            >
              <Columns4 className="size-3.5" />
              <span>4 Cols</span>
            </button>
          </div>

          {/* Search & Live Filter */}
          <div className="relative min-w-[190px] max-w-xs flex-1">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <Input
              id="beatFilterInput"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter beats, dialogue, assets..."
              className="h-7 pl-8 pr-6 text-xs bg-card border-border shadow-none"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs cursor-pointer"
                title="Clear filter"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Right Editorial Controls */}
        <div className="flex items-center gap-1.5 ml-auto">
          <Button
            size="sm"
            variant="outline"
            id="btnCloseDrawers"
            onClick={() => {
              setCloseDrawersSignal((n) => n + 1);
              toast.info("Collapsed all candidate audition drawers");
            }}
            className="h-7 gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            title="Collapse all open candidate drawers"
          >
            <FoldVertical className="size-3.5" />
            <span>Close All Drawers</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            id="btnToggleScripts"
            onClick={() => setAllScriptsExpanded((s) => !s)}
            className="h-7 gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            title="Toggle script notes across all beats"
          >
            {allScriptsExpanded ? <ChevronsDownUp className="size-3.5" /> : <ChevronsUpDown className="size-3.5" />}
            <span>{allScriptsExpanded ? "Collapse Scripts" : "Expand Scripts"}</span>
          </Button>

          <Button
            size="sm"
            variant="default"
            id="btnAddBeatEnd"
            onClick={() => addBeat()}
            className="h-7 gap-1 text-xs font-semibold shadow-xs cursor-pointer"
            title="Add a new blank beat at the end"
          >
            <Plus className="size-3.5" />
            <span>+ Add Beat</span>
          </Button>
        </div>
      </div>

      {/* --- Filter Alert Notice --- */}
      {filterQuery && (
        <div className="flex items-center justify-between rounded-lg bg-blue-50 border border-blue-200 px-3 py-1.5 text-xs text-blue-900">
          <span>
            Filtering by &quot;<strong>{filterQuery}</strong>&quot; — Showing {filteredBeats.length} of {video.beats.length} beats
          </span>
          <button
            type="button"
            onClick={() => setFilterQuery("")}
            className="font-semibold text-blue-700 hover:text-blue-900 underline cursor-pointer"
          >
            Reset
          </button>
        </div>
      )}

      {/* --- Filmstrip Beat Cards Grid --- */}
      <div id="beatGrid" className={gridClass}>
        {filteredBeats.map((b, i) => (
          <BeatCard
            key={b.id}
            beat={b}
            video={video}
            index={i}
            total={video.beats.length}
            selected={selectedBeatId === b.id}
            onSelect={() => onSelectBeat(b.id)}
            onChanged={onChanged}
            onAddTake={onAddTake}
            onFlag={onFlag}
            onInsertAfter={() => addBeat(b.order + 1)}
            isPlayingBeat={previewingBeatId === b.id}
            onTogglePlayBeat={() => setPreviewingBeatId((prev) => (prev === b.id ? null : b.id))}
            format={format}
            showSafeZone={safeZone}
            closeDrawersSignal={closeDrawersSignal}
            allScriptsExpanded={allScriptsExpanded}
          />
        ))}
      </div>
    </div>
  );
}
