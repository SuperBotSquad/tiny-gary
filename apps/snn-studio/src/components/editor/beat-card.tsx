"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronsDownUp,
  CornerUpRight,
  ChevronsUpDown,
  Copy,
  Edit2,
  FileText,
  Film,
  Image as ImageIcon,
  Maximize2,
  MessageSquare,
  Paperclip,
  Pause,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { BeatDTO, TakeDTO, VideoFullDTO } from "@/lib/types";
import { del, errorMessage, patch, post } from "@/lib/api";
import { dbToGain, isAudioStemTake, resolveBeatAudio, resolveBeatVisual, resolveCategory } from "@/lib/beat-visual";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/components/studio/status-pill";
import { HelpTip } from "@/components/studio/help-tip";
import { MediaPreview } from "@/components/media/media-preview";
import { BeatPlayer } from "@/components/editor/beat-player";
import { BeatPreviewDialog } from "@/components/editor/beat-preview-dialog";
import { ReferencePreviewDialog } from "@/components/editor/reference-preview-dialog";
import {
  TakeBin,
  getTakeCategory,
  type TakeCategory,
} from "@/components/editor/take-bin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * The one place to set a video take's own (baked-in) audio: mute it, or trim it by dB.
 * Both values are saved on the take (`muted`, `volumeDb`) and used by the beat preview,
 * the whole-video preview (V1 clip volume) and the FFmpeg render.
 */
function VideoAudioControl({ take, onChanged }: { take: TakeDTO; onChanged: () => void }) {
  const [dbText, setDbText] = useState(String(take.volumeDb ?? 0));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setDbText(String(take.volumeDb ?? 0));
  }, [take.id, take.volumeDb]);

  const save = async (body: { muted?: boolean; volumeDb?: number }) => {
    setSaving(true);
    try {
      await patch(`/api/takes/${take.id}`, body);
      if (body.muted !== undefined) {
        toast.success(body.muted ? `Video audio muted on Take #${take.takeNumber}` : `Video audio on for Take #${take.takeNumber}`);
      } else if (body.volumeDb !== undefined) {
        toast.success(`Video audio set to ${body.volumeDb > 0 ? "+" : ""}${body.volumeDb} dB on Take #${take.takeNumber}`);
      }
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const commitDb = () => {
    const n = Number(dbText);
    if (dbText.trim() === "" || !Number.isFinite(n)) {
      setDbText(String(take.volumeDb ?? 0));
      return;
    }
    const clamped = Math.max(-60, Math.min(24, Math.round(n * 10) / 10));
    setDbText(String(clamped));
    if (clamped !== (take.volumeDb ?? 0)) void save({ volumeDb: clamped });
  };

  const muted = Boolean(take.muted);
  return (
    <div
      className="video-audio-control flex items-center gap-1 rounded bg-background border border-border/60 pl-0.5 pr-1.5 py-0.5 shrink-0"
      title="This video take's own (baked-in) audio. Saved on the take; used by Preview Beat, Preview Whole Video and the render."
    >
      <button
        type="button"
        disabled={saving}
        onClick={() => void save({ muted: !muted })}
        className={cn(
          "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer transition-colors disabled:opacity-50",
          muted ? "text-rose-500 hover:bg-rose-500/10" : "text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10",
        )}
        title={muted ? "Video audio is muted. Click to unmute." : "Video audio is on. Click to mute."}
        aria-pressed={muted}
      >
        {muted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}
        {muted ? "Video Muted" : "Video Audio"}
      </button>
      <input
        type="number"
        step={1}
        min={-60}
        max={24}
        value={dbText}
        disabled={saving || muted}
        onChange={(e) => setDbText(e.target.value)}
        onBlur={commitDb}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        className="h-5 w-12 rounded border border-border/60 bg-muted/40 px-1 text-[10px] font-mono text-right tabular-nums disabled:opacity-40"
        aria-label="Video audio level in dB"
        title="Trim the video's own audio in dB (0 = as recorded, negative = quieter)"
      />
      <span className="text-[9px] text-muted-foreground">dB</span>
    </div>
  );
}

/**
 * Stage Audio Desk Console:
 * Displayed in the Cinema Stage when Audio modality tab is active.
 * Shows multi-stem master mix status, dancing spectrum visualizer, and live playback.
 */
function StageAudioDesk({
  approvedAudios,
  allAudios,
  onAddAudio,
}: {
  beat?: BeatDTO;
  approvedAudios: TakeDTO[];
  allAudios: TakeDTO[];
  onAddAudio: () => void;
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRefs = useRef<HTMLAudioElement[]>([]);

  useEffect(() => {
    return () => {
      audioRefs.current.forEach((a) => {
        a.pause();
      });
      audioRefs.current = [];
    };
  }, []);

  function togglePlay() {
    if (isPlaying) {
      audioRefs.current.forEach((a) => a.pause());
      audioRefs.current = [];
      setIsPlaying(false);
    } else {
      if (approvedAudios.length === 0) {
        toast.info("No active audio stems to audition. Toggle a stem on in the Audio drawer below.");
        return;
      }
      const audios = approvedAudios.map((t) => {
        const audio = new Audio(t.asset.fileUrl);
        audio.volume = Math.min(1, dbToGain(t.volumeDb));
        return audio;
      });
      audios.forEach((a) => void a.play());
      if (audios[0]) {
        audios[0].onended = () => {
          setIsPlaying(false);
          audioRefs.current = [];
        };
      }
      audioRefs.current = audios;
      setIsPlaying(true);
    }
  }

  return (
    <div
      className={cn(
        "stage-audio-desk w-full h-full flex flex-col justify-between p-4 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-slate-100 select-none",
        isPlaying && "stage-audio-desk-playing",
      )}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-white/10 pb-2">
        <div className="flex items-center gap-1.5 font-bold text-xs uppercase tracking-wider text-blue-300">
          <Volume2 className="size-3.5 text-blue-400" />
          <span>MULTI-TRACK STEM DESK</span>
        </div>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-500/20 text-blue-200 border border-blue-500/30">
          {approvedAudios.length} Active Stems &bull; Master Mix
        </span>
      </div>

      {/* Middle Spectrum Dance Bars */}
      <div className="flex-1 flex items-center justify-center gap-1.5 py-4 min-h-[60px]">
        {allAudios.length === 0 ? (
          <div className="text-center text-slate-400 text-xs">
            <p className="font-semibold text-slate-200">No Attached Audio Stems</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Attach narration, foley cues, or ambient music</p>
          </div>
        ) : (
          Array.from({ length: 26 }).map((_, i) => (
            <div
              key={i}
              className="audio-spectrum-bar"
              style={{
                height: isPlaying ? `${Math.max(10, ((i * 19) % 40) + 10)}px` : "10px",
                animationDelay: `${(i % 5) * 0.12}s`,
              }}
            />
          ))
        )}
      </div>

      {/* Bottom Controls */}
      <div className="flex flex-col gap-2 rounded-md bg-black/40 border border-white/10 p-2.5">
        <div className="flex items-center justify-between text-[11px]">
          {allAudios.length > 0 ? (
            <button
              type="button"
              onClick={togglePlay}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer shadow-xs",
                isPlaying
                  ? "bg-rose-600 hover:bg-rose-500 text-white"
                  : "bg-blue-600 hover:bg-blue-500 text-white",
              )}
            >
              {isPlaying ? <Pause className="size-3 fill-current" /> : <Play className="size-3 fill-current" />}
              <span>{isPlaying ? "Pause Mix" : "Audition Mix"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onAddAudio}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="size-3" />
              <span>+ Pick from Library</span>
            </button>
          )}

          <span className="text-[10px] text-slate-400 font-mono">
            {approvedAudios.length} Active / {allAudios.length} Total Stems
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Stage Reference Moodboard:
 * Displayed in the Cinema Stage when the Refs modality tab is active.
 * Shows active reference assets with "Why is this included?" intent notes and click-to-preview.
 */
function StageReferenceMoodboard({
  activeReferences,
  allReferences,
  onAddReference,
  onOpenDrawer,
  onPreviewTake,
}: {
  activeReferences: TakeDTO[];
  allReferences: TakeDTO[];
  onAddReference: () => void;
  onOpenDrawer: () => void;
  onPreviewTake: (take: TakeDTO) => void;
}) {
  return (
    <div className="stage-reference-moodboard w-full h-full flex flex-col justify-between p-3.5 bg-gradient-to-br from-slate-950 via-purple-950/20 to-slate-950 text-slate-100 select-none overflow-hidden">
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-white/10 pb-1.5 shrink-0">
        <div className="flex items-center gap-1.5 font-bold text-xs uppercase tracking-wider text-purple-300">
          <Paperclip className="size-3.5 text-purple-400" />
          <span>REFERENCE MOODBOARD</span>
        </div>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-purple-500/20 text-purple-200 border border-purple-500/30">
          {activeReferences.length} Active Reference{activeReferences.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Middle Grid / Empty State */}
      <div className="flex-1 min-h-0 flex items-center justify-center py-2 overflow-y-auto studio-scroll">
        {activeReferences.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-4 text-center">
            <div className="size-10 mb-2 rounded-full bg-purple-950/50 border border-purple-800/40 flex items-center justify-center text-purple-400">
              <Paperclip className="size-5" />
            </div>
            <p className="font-bold text-sm text-slate-100">No Active Reference Assets</p>
            <p className="text-xs text-slate-400 max-w-sm mt-0.5 mb-3 leading-relaxed">
              Attach character images, style plates, motion references, or audio cues to guide beat generation
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onAddReference}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-md bg-purple-600 hover:bg-purple-500 text-white transition-all cursor-pointer shadow-xs"
              >
                <Plus className="size-3" />
                <span>+ Pick Reference Asset</span>
              </button>
              {allReferences.length > 0 && (
                <button
                  type="button"
                  onClick={onOpenDrawer}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer border border-white/20"
                >
                  <span>Open Reference Assets ({allReferences.length})</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div
            className={cn(
              "w-full h-full grid gap-2.5 p-1 content-start auto-rows-max",
              activeReferences.length === 1
                ? "grid-cols-1 max-w-sm mx-auto"
                : activeReferences.length <= 4
                  ? "grid-cols-2"
                  : "grid-cols-3",
            )}
          >
            {activeReferences.map((t, i) => {
              const thumbUrl = t.asset.thumbnailUrl || (t.asset.mediaType === "image" ? t.asset.fileUrl : null);
              return (
                <div
                  key={t.id}
                  onClick={() => onPreviewTake(t)}
                  className="group relative flex flex-col justify-between rounded-md border border-purple-500/30 bg-slate-900/80 p-2 hover:border-purple-400 hover:bg-slate-900 cursor-pointer transition-all overflow-hidden shadow-xs"
                  title={t.notes ? `"${t.notes}" — Click to preview` : `Click to preview reference asset`}
                >
                  <div className="relative aspect-video w-full rounded overflow-hidden bg-black/60 flex items-center justify-center">
                    {thumbUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbUrl} alt="" className="h-full w-full object-cover" />
                    ) : t.asset.mediaType === "video" ? (
                      <Film className="size-5 text-slate-400" />
                    ) : (
                      <Volume2 className="size-5 text-cyan-400" />
                    )}
                    <span className="absolute top-1 left-1 rounded bg-black/80 px-1 text-[8px] font-mono font-bold text-purple-300">
                      #{i + 1}
                    </span>
                    <span className="absolute top-1 right-1 rounded bg-black/80 px-1 text-[8px] font-mono uppercase text-slate-300">
                      {t.asset.mediaType}
                    </span>

                    {/* Hover preview indicator */}
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <span className="inline-flex items-center gap-1 rounded bg-purple-600/90 px-2 py-0.5 text-[9px] font-semibold text-white shadow">
                        <Maximize2 className="size-3" /> Preview
                      </span>
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-col gap-0.5 min-w-0">
                    <span className="truncate text-[11px] font-semibold text-slate-200">{t.asset.name}</span>
                    {t.notes && (
                      <span className="line-clamp-2 text-[9px] text-purple-300/80 italic font-mono leading-tight">
                        &quot;{t.notes}&quot;
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Footer */}
      <div className="flex items-center justify-between border-t border-white/10 pt-1 text-[10px] text-slate-400 shrink-0">
        <span>Click any reference asset to preview full size or use the drawer below to manage notes</span>
        <button
          type="button"
          onClick={onOpenDrawer}
          className="text-purple-300 hover:text-purple-200 font-medium underline cursor-pointer"
        >
          Manage Reference Assets &rarr;
        </button>
      </div>
    </div>
  );
}

export function BeatCard({
  beat,
  video,
  total,
  selected,
  onSelect,
  onChanged,
  onAddTake,
  onInsertAfter,
  isPlayingBeat: controlledIsPlaying,
  onTogglePlayBeat,
  format = "16:9",
  showSafeZone = false,
  closeDrawersSignal,
  allScriptsExpanded,
}: {
  beat: BeatDTO;
  video: VideoFullDTO;
  index: number;
  total: number;
  selected: boolean;
  onSelect: () => void;
  onChanged: () => void;
  onAddTake: (beat: BeatDTO, category?: TakeCategory) => void;
  onFlag?: (beat: BeatDTO) => void;
  onInsertAfter?: () => void;
  isPlayingBeat?: boolean;
  onTogglePlayBeat?: () => void;
  format?: "16:9" | "9:16";
  showSafeZone?: boolean;
  closeDrawersSignal?: number;
  allScriptsExpanded?: boolean;
}) {
  const [script, setScript] = useState(beat.scriptText ?? "");
  const [title, setTitle] = useState(beat.title ?? "");
  const [duration, setDuration] = useState(String(beat.duration));
  const [directorNotes, setDirectorNotes] = useState(beat.directorNotes ?? "");
  const [previewTake, setPreviewTake] = useState<TakeDTO | null>(null);
  const [previewReferenceTake, setPreviewReferenceTake] = useState<TakeDTO | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  // Other videos in this project, loaded only while the "move to another video" menu is open.
  const { data: siblingVideos } = useSWR<Array<{ id: string; title: string; status: string }>>(
    sendOpen ? `/api/projects/${video.projectId}/videos` : null,
  );
  const [targetOrderText, setTargetOrderText] = useState(String(beat.order));

  useEffect(() => {
    setTargetOrderText(String(beat.order));
  }, [beat.order]);

  const handleMoveToTarget = async () => {
    const target = parseInt(targetOrderText, 10);
    if (!Number.isFinite(target) || target < 1 || target > total || target === beat.order) {
      setMoveOpen(false);
      return;
    }
    setMoveOpen(false);
    try {
      await patch(`/api/beats/${beat.id}`, { order: target });
      toast.success(`Moved ${beat.title ?? `Beat ${beat.order}`} to position ${target}`);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  // Categorize candidate visual, audio, and reference takes
  const candidateStarts = useMemo(
    () => beat.takes.filter((t) => getTakeCategory(t) === "start_image"),
    [beat.takes],
  );
  const candidateStops = useMemo(
    () => beat.takes.filter((t) => getTakeCategory(t) === "stop_image"),
    [beat.takes],
  );
  const candidateVideos = useMemo(
    () => beat.takes.filter((t) => getTakeCategory(t) === "video"),
    [beat.takes],
  );
  const allAudios = useMemo(
    () => beat.takes.filter((t) => getTakeCategory(t) === "audio"),
    [beat.takes],
  );
  // Active stems, exactly the set the timeline lays out for this beat
  const approvedAudios = useMemo(() => resolveBeatAudio(beat.takes), [beat.takes]);
  const candidateReferences = useMemo(
    () => beat.takes.filter((t) => getTakeCategory(t) === "reference"),
    [beat.takes],
  );
  const activeReferences = useMemo(
    () => candidateReferences.filter((t) => t.isActive),
    [candidateReferences],
  );

  // What each drawer puts on the stage: the active take, else the first candidate (shared rule, so the
  // stage, Preview Beat and the timeline layout all pick the same take).
  const activeVideo = useMemo(() => resolveCategory(beat.takes, "video"), [beat.takes]);
  const activeStart = useMemo(() => resolveCategory(beat.takes, "start_image"), [beat.takes]);
  const activeStop = useMemo(() => resolveCategory(beat.takes, "stop_image"), [beat.takes]);

  // Stems for Preview Beat: an auditioned stem alone, otherwise the active stems the timeline uses
  const effectiveAudios = useMemo(() => {
    if (previewTake && isAudioStemTake(previewTake)) return [previewTake];
    return approvedAudios;
  }, [previewTake, approvedAudios]);

  // Viewer mode state: "video" | "start_image" | "stop_image" | "sync" | "audio" | "reference"
  const defaultMode: "video" | "start_image" | "stop_image" | "sync" | "audio" | "reference" = activeVideo
    ? "video"
    : activeStart
      ? "start_image"
      : "video";
  const [viewerMode, setViewerMode] = useState<"video" | "start_image" | "stop_image" | "sync" | "audio" | "reference">(defaultMode);
  const [openDrawer, setOpenDrawer] = useState<"start_image" | "video" | "stop_image" | "audio" | "reference" | null>(null);

  // Sync mode tracking
  const isPlayingSync = controlledIsPlaying !== undefined ? controlledIsPlaying : viewerMode === "sync";

  const [theaterOpen, setTheaterOpen] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [commentFilter, setCommentFilter] = useState<"all" | "open" | "resolved">("all");
  const [comment, setComment] = useState("");
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState("");
  const commentsListRef = useRef<HTMLDivElement>(null);

  const unresolved = useMemo(() => beat.comments.filter((c) => !c.resolved).length, [beat.comments]);

  // Sort and filter: Open comments ALWAYS float to the top; within each group, newest comments are at top!
  const sortedAndFilteredComments = useMemo(() => {
    let list = [...beat.comments];
    if (commentFilter === "open") {
      list = list.filter((c) => !c.resolved);
    } else if (commentFilter === "resolved") {
      list = list.filter((c) => c.resolved);
    }
    return list.sort((a, b) => {
      // 1. Open/unresolved comments always come first
      if (a.resolved !== b.resolved) {
        return a.resolved ? 1 : -1;
      }
      // 2. Newest comments at top
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [beat.comments, commentFilter]);

  // Script accordion state
  const [scriptExpanded, setScriptExpanded] = useState(false);

  useEffect(() => {
    if (allScriptsExpanded !== undefined) {
      setScriptExpanded(allScriptsExpanded);
    }
  }, [allScriptsExpanded]);

  // Drawer toggle & signals
  useEffect(() => {
    if (closeDrawersSignal && closeDrawersSignal > 0) {
      setOpenDrawer(null);
    }
  }, [closeDrawersSignal]);

  function toggleDrawer(modality: "start_image" | "video" | "stop_image" | "audio" | "reference") {
    if (openDrawer === modality) {
      setOpenDrawer(null);
    } else {
      setOpenDrawer(modality);
      setViewerMode(modality);
    }
  }

  useEffect(() => {
    setScript(beat.scriptText ?? "");
    setTitle(beat.title ?? "");
    setDuration(String(beat.duration));
    setDirectorNotes(beat.directorNotes ?? "");
  }, [beat.scriptText, beat.title, beat.duration, beat.directorNotes]);

  useEffect(() => {
    if (previewTake && !beat.takes.some((t) => t.id === previewTake.id)) setPreviewTake(null);
  }, [beat.takes, previewTake]);

  useEffect(() => {
    if (previewReferenceTake) {
      const fresh = beat.takes.find((t) => t.id === previewReferenceTake.id);
      if (!fresh) {
        setPreviewReferenceTake(null);
      } else if (fresh.notes !== previewReferenceTake.notes || fresh.isActive !== previewReferenceTake.isActive) {
        setPreviewReferenceTake(fresh);
      }
    }
  }, [beat.takes, previewReferenceTake]);

  async function save(body: Record<string, unknown>) {
    try {
      await patch(`/api/beats/${beat.id}`, body);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const handleToggleReferenceActive = async (take: TakeDTO) => {
    try {
      await patch(`/api/takes/${take.id}`, { isActive: !take.isActive });
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleUpdateReferenceNotes = async (take: TakeDTO, notes: string) => {
    try {
      await patch(`/api/takes/${take.id}`, { notes });
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  // Active stage modality: if an audition drawer is open, stage synchronizes to that modality!
  const activeModality = openDrawer ?? viewerMode;

  // Determine active displayed take for the selected viewer mode
  // Persist the video-audio mute on the take (shared by the beat preview, whole-video preview and render)
  const persistVideoMute = async (take: TakeDTO | null, muted: boolean) => {
    if (!take || take.asset.mediaType !== "video") return;
    try {
      await patch(`/api/takes/${take.id}`, { muted });
      toast.success(muted ? `Video audio muted on Take #${take.takeNumber}` : `Video audio unmuted on Take #${take.takeNumber}`);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const displayedTake: TakeDTO | null = useMemo(() => {
    if (activeModality === "start_image") {
      return previewTake && (previewTake.tag === "start_image" || (previewTake.asset.mediaType === "image" && previewTake.tag !== "stop_image"))
        ? previewTake
        : activeStart;
    } else if (activeModality === "stop_image") {
      return previewTake && previewTake.tag === "stop_image" ? previewTake : activeStop;
    } else if (activeModality === "video") {
      return previewTake && (previewTake.tag === "video" || previewTake.asset.mediaType === "video")
        ? previewTake
        : (activeVideo ?? activeStart);
    } else if (activeModality === "sync" || isPlayingSync) {
      if (previewTake && (previewTake.tag === "video" || previewTake.asset.mediaType === "video" || previewTake.tag === "start_image" || previewTake.asset.mediaType === "image")) {
        return previewTake;
      }
      // Beat preview honours the selection exactly like the timeline layout does
      return resolveBeatVisual(beat.takes);
    }
    return resolveBeatVisual(beat.takes);
  }, [activeModality, isPlayingSync, previewTake, activeStart, activeStop, activeVideo, beat.takes]);

  // Top-left Stage Mode Badge text
  let modeIndicatorText = "";
  if (activeModality === "video") {
    modeIndicatorText = displayedTake
      ? displayedTake.isActive
        ? `Active Video: Take #${displayedTake.takeNumber}`
        : `Previewing Video: Take #${displayedTake.takeNumber}`
      : "No Active Video Selected";
  } else if (activeModality === "start_image") {
    modeIndicatorText = displayedTake
      ? displayedTake.isActive
        ? `Active Start Plate: Take #${displayedTake.takeNumber}`
        : `Previewing Start Plate: Take #${displayedTake.takeNumber}`
      : "No Active Start Plate";
  } else if (activeModality === "stop_image") {
    modeIndicatorText = displayedTake
      ? displayedTake.isActive
        ? `Active Stop Plate: Take #${displayedTake.takeNumber}`
        : `Previewing Stop Plate: Take #${displayedTake.takeNumber}`
      : "No Stop Plate (Cut-to-cut)";
  } else if (activeModality === "audio") {
    modeIndicatorText = `Audio Desk: ${effectiveAudios.length} Active Stem${effectiveAudios.length === 1 ? "" : "s"}`;
  } else if (activeModality === "reference") {
    modeIndicatorText = `Reference Assets: ${activeReferences.length} Active / ${candidateReferences.length} Attached`;
  } else if (activeModality === "sync" || isPlayingSync) {
    modeIndicatorText = "Beat Sync Playback";
  }

  // Opening Theater must silence the in-card "Preview Beat" player, otherwise both play at once.
  const openTheater = () => {
    if (isPlayingSync) {
      if (controlledIsPlaying && onTogglePlayBeat) onTogglePlayBeat();
      setViewerMode(defaultMode);
    }
    setTheaterOpen(true);
  };


  return (
    <article
      id={`beat-${beat.id}`}
      onClick={onSelect}
      className={cn(
        "beat-card flex flex-col gap-2.5 rounded-xl border bg-card p-3 transition-all min-w-0 max-w-full shadow-card select-none",
        selected ? "border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)]" : "border-border",
        beat.status === "needs_retake" && "border-rose-400 ring-1 ring-rose-400/40",
      )}
    >
      {/* --- Top Command Header --- */}
      <header className="flex flex-wrap items-center gap-2 min-w-0">
        {/* Beat Order Badge / Quick Position Jump */}
        <Popover open={moveOpen} onOpenChange={setMoveOpen}>
          <HelpTip tip={`Beat ${beat.order} of ${total}. Click to move to specific position`}>
            <PopoverTrigger asChild>
              <button
                type="button"
                id={`btnOrderBadge-${beat.id}`}
                className="inline-flex size-6 items-center justify-center rounded-md bg-muted text-xs font-bold shrink-0 border border-border/80 hover:bg-muted/80 hover:border-primary/50 cursor-pointer transition-colors"
                aria-label={`Beat ${beat.order} of ${total}. Click to move.`}
                onClick={(e) => e.stopPropagation()}
              >
                {beat.order}
              </button>
            </PopoverTrigger>
          </HelpTip>
          <PopoverContent className="w-52 p-2.5 text-xs shadow-lg" align="start" onClick={(e) => e.stopPropagation()}>
            <div className="font-semibold mb-1 text-foreground">Move Beat</div>
            <p className="text-[11px] text-muted-foreground mb-2">
              Move to position (1–{total}):
            </p>
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min={1}
                max={total}
                value={targetOrderText}
                onChange={(e) => setTargetOrderText(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === "Enter") {
                    await handleMoveToTarget();
                  }
                }}
                className="h-7 w-16 text-center font-mono text-xs"
              />
              <Button size="sm" className="h-7 text-xs flex-1 cursor-pointer" onClick={handleMoveToTarget}>
                Move
              </Button>
            </div>
          </PopoverContent>
        </Popover>
        {beat.character && (
          <span className="text-[10px] font-mono uppercase font-bold px-1.5 py-0.5 rounded bg-muted/80 text-muted-foreground border border-border/60 shrink-0">
            {beat.character}
          </span>
        )}
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title !== (beat.title ?? "") && save({ title })}
          className="h-7 min-w-[140px] max-w-[340px] flex-1 border-transparent bg-transparent px-1 font-semibold text-xs shadow-none hover:border-border focus-visible:border-border"
          placeholder={`Beat ${beat.order}`}
        />
        <HelpTip tip="Nominal pacing duration">
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
            <Input
              type="number"
              step="0.5"
              min="0.5"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              onBlur={() =>
                Number(duration) > 0 && Number(duration) !== beat.duration && save({ duration: Number(duration) })
              }
              className="h-7 w-13 px-1 text-right font-mono text-xs"
            />
            s
          </span>
        </HelpTip>

        {/* Status Dropdown */}
        <Select
          value={beat.status}
          onValueChange={(val) => {
            save({ status: val });
            if (val === "needs_retake") {
              setShowComments(true);
              toast.info("Beat marked as Needs Retake. Add details in comments.");
            } else if (val === "approved") {
              toast.success("Beat marked Approved");
            }
          }}
        >
          <SelectTrigger
            size="sm"
            className="h-7 w-auto gap-1.5 rounded-full border border-border/80 bg-background hover:bg-muted/60 px-2 py-0 shadow-none cursor-pointer shrink-0 transition-colors"
          >
            <StatusPill status={beat.status} className="border-0 bg-transparent p-0 h-auto" />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="review">In Review (Not Approved)</SelectItem>
            <SelectItem value="needs_retake">Needs Retake</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
          </SelectContent>
        </Select>

        {/* Comments Button */}
        <HelpTip tip="View & add comments on this beat">
          <Button
            size="xs"
            variant={showComments ? "secondary" : "outline"}
            onClick={(e) => {
              e.stopPropagation();
              setShowComments((s) => !s);
            }}
            className={cn(
              "h-7 gap-1.5 rounded-lg px-2 text-xs font-medium cursor-pointer shrink-0 transition-colors",
              showComments && "bg-muted text-foreground border-border",
              unresolved > 0 && !showComments && "border-amber-500/60 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10",
            )}
          >
            <MessageSquare className="size-3.5" />
            <span>Comments</span>
            {unresolved > 0 ? (
              <span className="rounded-full bg-rose-500/20 px-1.5 py-0.2 text-[10px] text-rose-600 dark:text-rose-300 font-bold">
                {unresolved}
              </span>
            ) : beat.comments.length > 0 ? (
              <span className="inline-flex items-center text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
            ) : null}
          </Button>
        </HelpTip>

        {/* Quick Beat Sync Preview Button (With Animated Visualizer Wave-Bars) */}
        <HelpTip tip="Toggle beat sync playback with active visual and audio stems">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onTogglePlayBeat) {
                onTogglePlayBeat();
              } else {
                setViewerMode((m) => (m === "sync" ? defaultMode : "sync"));
              }
            }}
            className={cn(
              "btn-preview-beat inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer border transition-all shrink-0",
              viewerMode === "sync" || isPlayingSync
                ? "is-playing bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800"
                : "bg-emerald-50 text-emerald-700 border-emerald-400 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700",
            )}
          >
            {viewerMode === "sync" || isPlayingSync ? (
              <Pause className="size-3 fill-current" />
            ) : (
              <Play className="size-3 fill-current" />
            )}
            <span>{viewerMode === "sync" || isPlayingSync ? "Playing" : "Preview Beat"}</span>
            <span className={cn("waveform-visualizer", (viewerMode === "sync" || isPlayingSync) && "is-playing")}>
              <span className="wave-bar" />
              <span className="wave-bar" />
              <span className="wave-bar" />
              <span className="wave-bar" />
            </span>
          </button>
        </HelpTip>

        {/* Right utility buttons: Move Earlier, Move Later, Duplicate, Insert, Delete */}
        <div className="ml-auto flex items-center gap-1 shrink-0">
          <HelpTip tip="Move beat earlier">
            <Button
              size="icon-xs"
              variant="ghost"
              id={`btnMoveBeatEarlier-${beat.id}`}
              disabled={beat.order <= 1}
              aria-label="Move beat earlier"
              className="size-7 text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
              onClick={async (e) => {
                e.stopPropagation();
                try {
                  await patch(`/api/beats/${beat.id}`, { order: beat.order - 1 });
                  toast.success(`Moved ${beat.title ?? `Beat ${beat.order}`} earlier`);
                  onChanged();
                } catch (err) {
                  toast.error(errorMessage(err));
                }
              }}
            >
              <ArrowLeft className="size-3.5" />
            </Button>
          </HelpTip>

          <HelpTip tip="Move beat later">
            <Button
              size="icon-xs"
              variant="ghost"
              id={`btnMoveBeatLater-${beat.id}`}
              disabled={beat.order >= total}
              aria-label="Move beat later"
              className="size-7 text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
              onClick={async (e) => {
                e.stopPropagation();
                try {
                  await patch(`/api/beats/${beat.id}`, { order: beat.order + 1 });
                  toast.success(`Moved ${beat.title ?? `Beat ${beat.order}`} later`);
                  onChanged();
                } catch (err) {
                  toast.error(errorMessage(err));
                }
              }}
            >
              <ArrowRight className="size-3.5" />
            </Button>
          </HelpTip>

          <HelpTip tip="Duplicate this beat (clones script, active take, all candidates & stems)">
            <Button
              size="icon-xs"
              variant="ghost"
              id={`btnDuplicateBeat-${beat.id}`}
              aria-label="Duplicate beat"
              className="size-7 text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={async (e) => {
                e.stopPropagation();
                try {
                  await post(`/api/beats/${beat.id}/duplicate`, {});
                  toast.success(`Duplicated ${beat.title ?? `Beat ${beat.order}`}`);
                  onChanged();
                } catch (err) {
                  toast.error(errorMessage(err));
                }
              }}
            >
              <Copy className="size-3.5" />
            </Button>
          </HelpTip>

          <Popover open={sendOpen} onOpenChange={setSendOpen}>
            <HelpTip tip="Move this beat, with its takes and comments, to another video in this project">
              <PopoverTrigger asChild>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  id={`btnMoveBeatToVideo-${beat.id}`}
                  aria-label="Move beat to another video"
                  className="size-7 text-muted-foreground hover:text-foreground cursor-pointer"
                  onClick={(e) => e.stopPropagation()}
                >
                  <CornerUpRight className="size-3.5" />
                </Button>
              </PopoverTrigger>
            </HelpTip>
            <PopoverContent align="end" className="w-72 p-2" onClick={(e) => e.stopPropagation()}>
              <div className="px-1 pb-1.5 text-xs font-medium">Move to the end of…</div>
              <div className="max-h-64 space-y-0.5 overflow-y-auto">
                {!siblingVideos ? (
                  <p className="px-1 text-xs text-muted-foreground">Loading videos…</p>
                ) : siblingVideos.filter((v) => v.id !== video.id).length === 0 ? (
                  <p className="px-1 text-xs text-muted-foreground">This project has no other videos.</p>
                ) : (
                  siblingVideos
                    .filter((v) => v.id !== video.id)
                    .map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-muted"
                        onClick={async () => {
                          try {
                            await patch(`/api/beats/${beat.id}`, { videoId: v.id });
                            toast.success(`Moved ${beat.title ?? `Beat ${beat.order}`} to "${v.title}"`);
                            setSendOpen(false);
                            onChanged();
                          } catch (err) {
                            toast.error(errorMessage(err));
                          }
                        }}
                      >
                        <span className="truncate">{v.title}</span>
                        <span className="shrink-0 text-[10px] text-muted-foreground">{v.status}</span>
                      </button>
                    ))
                )}
              </div>
            </PopoverContent>
          </Popover>

          {onInsertAfter && (
            <HelpTip tip="Insert a blank beat after this one">
              <Button
                size="icon-xs"
                variant="ghost"
                id={`btnInsertBeat-${beat.id}`}
                aria-label="Insert beat after"
                className="size-7 text-muted-foreground hover:text-foreground cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onInsertAfter();
                }}
              >
                <Plus className="size-3.5" />
              </Button>
            </HelpTip>
          )}

          <HelpTip tip="Delete this beat">
            <Button
              size="icon-xs"
              variant="ghost"
              id={`btnDeleteBeat-${beat.id}`}
              className="size-7 text-muted-foreground hover:text-rose-500 cursor-pointer"
              aria-label="Delete beat"
              onClick={async (e) => {
                e.stopPropagation();
                if (!confirm(`Delete ${beat.title ?? `Beat ${beat.order}`}?`)) return;
                try {
                  await del(`/api/beats/${beat.id}`);
                  toast.success("Beat deleted");
                  onChanged();
                } catch (err) {
                  toast.error(errorMessage(err));
                }
              }}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </HelpTip>
        </div>
      </header>

      {/* --- Comments Drawer (Directly under Header) --- */}
      {showComments && (
        <div
          className="space-y-2 rounded-lg border border-border/80 bg-muted/20 p-2.5 transition-all text-xs"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Comments Header Bar with Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border/40 pb-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <MessageSquare className="size-3.5 text-muted-foreground" /> Beat Comments
              </span>
              {unresolved > 0 ? (
                <span className="rounded-full bg-rose-500/20 px-1.5 py-0.2 text-[10px] text-rose-600 dark:text-rose-300 font-bold">
                  {unresolved} open
                </span>
              ) : beat.comments.length > 0 ? (
                <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.2 text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                  All resolved ✓
                </span>
              ) : null}
            </div>

            {/* Filter Pills */}
            {beat.comments.length > 0 && (
              <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-md border border-border/50 text-[10px]">
                <button
                  type="button"
                  onClick={() => setCommentFilter("all")}
                  className={cn(
                    "px-2 py-0.5 rounded font-medium cursor-pointer transition-all",
                    commentFilter === "all" ? "bg-background text-foreground shadow-xs font-semibold" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  All ({beat.comments.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCommentFilter("open")}
                  className={cn(
                    "px-2 py-0.5 rounded font-medium cursor-pointer transition-all flex items-center gap-1",
                    commentFilter === "open" ? "bg-rose-500/20 text-rose-700 dark:text-rose-300 shadow-xs font-semibold" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Open ({unresolved})
                </button>
                <button
                  type="button"
                  onClick={() => setCommentFilter("resolved")}
                  className={cn(
                    "px-2 py-0.5 rounded font-medium cursor-pointer transition-all",
                    commentFilter === "resolved" ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shadow-xs font-semibold" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Resolved ({beat.comments.length - unresolved})
                </button>
              </div>
            )}

            <Button
              size="icon-xs"
              variant="ghost"
              className="size-5 text-muted-foreground hover:text-foreground cursor-pointer ml-auto"
              onClick={() => setShowComments(false)}
              title="Close comments"
            >
              <X className="size-3" />
            </Button>
          </div>

          {beat.comments.length === 0 && (
            <p className="text-muted-foreground py-2 text-center italic">
              No comments yet. Type below to add feedback or instructions.
            </p>
          )}

          {beat.comments.length > 0 && sortedAndFilteredComments.length === 0 && (
            <p className="text-muted-foreground py-2 text-center italic">
              No {commentFilter} comments on this beat.
            </p>
          )}

          {sortedAndFilteredComments.length > 0 && (
            <div ref={commentsListRef} className="space-y-1.5 max-h-72 overflow-y-auto studio-scroll pr-1.5">
              {sortedAndFilteredComments.map((c) => {
                const isEditing = editingCommentId === c.id;
                return (
                  <div
                    key={c.id}
                    className={cn(
                      "rounded-md border p-2 text-xs transition-all",
                      c.resolved
                        ? "opacity-60 bg-muted/20 border-border/50"
                        : "bg-card border-border border-l-4 border-l-amber-500 dark:border-l-amber-400 shadow-xs",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span className="font-semibold text-foreground">{c.authorName || "Operator"}</span>
                        <span className="text-muted-foreground text-[10px]">&bull; {c.authorType || "editor"}</span>
                        {c.resolved ? (
                          <span className="rounded bg-emerald-500/20 px-1 text-[9px] text-emerald-600 dark:text-emerald-400 font-medium">
                            resolved
                          </span>
                        ) : (
                          <span className="rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 px-1 text-[9px] font-bold">
                            open
                          </span>
                        )}
                        <span className="text-[10px] text-muted-foreground/60 font-mono">
                          {new Date(c.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className={cn(
                            "cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors",
                            c.resolved
                              ? "text-muted-foreground hover:bg-muted hover:text-foreground"
                              : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-400/30",
                          )}
                          onClick={async () => {
                            try {
                              await patch(`/api/comments/${c.id}`, { resolved: !c.resolved });
                              onChanged();
                            } catch (err) {
                              toast.error(errorMessage(err));
                            }
                          }}
                        >
                          {c.resolved ? "Reopen" : "✓ Resolve"}
                        </button>
                        {!isEditing && (
                          <button
                            type="button"
                            title="Edit comment"
                            className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                            onClick={() => {
                              setEditingCommentId(c.id);
                              setEditingCommentText(c.content);
                            }}
                          >
                            <Edit2 className="size-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Delete comment"
                          className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500 transition-colors"
                          onClick={async () => {
                            if (confirm("Are you sure you want to delete this comment?")) {
                              try {
                                await del(`/api/comments/${c.id}`);
                                toast.success("Comment deleted");
                                onChanged();
                              } catch (err) {
                                toast.error(errorMessage(err));
                              }
                            }
                          }}
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-1.5">
                        <Input
                          value={editingCommentText}
                          onChange={(e) => setEditingCommentText(e.target.value)}
                          className="h-7 text-xs bg-muted/40"
                          autoFocus
                          onKeyDown={async (e) => {
                            if (e.key === "Enter" && editingCommentText.trim()) {
                              try {
                                await patch(`/api/comments/${c.id}`, { content: editingCommentText.trim() });
                                setEditingCommentId(null);
                                onChanged();
                                toast.success("Comment updated");
                              } catch (err) {
                                toast.error(errorMessage(err));
                              }
                            } else if (e.key === "Escape") {
                              setEditingCommentId(null);
                            }
                          }}
                        />
                        <div className="flex justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[10px] cursor-pointer"
                            onClick={() => setEditingCommentId(null)}
                          >
                            <X className="mr-1 size-3" /> Cancel
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-6 px-2 text-[10px] cursor-pointer"
                            disabled={!editingCommentText.trim()}
                            onClick={async () => {
                              try {
                                await patch(`/api/comments/${c.id}`, { content: editingCommentText.trim() });
                                setEditingCommentId(null);
                                onChanged();
                                toast.success("Comment updated");
                              } catch (err) {
                                toast.error(errorMessage(err));
                              }
                            }}
                          >
                            <Check className="mr-1 size-3" /> Save
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap text-foreground/90 leading-relaxed font-sans">{c.content}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex gap-1.5 pt-1">
            <Input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Add feedback or notes (Press Enter or click Post)…"
              className="h-8 text-xs bg-background"
              onKeyDown={async (e) => {
                if (e.key === "Enter" && comment.trim()) {
                  try {
                    await post(`/api/videos/${video.id}/beats/${beat.id}/comments`, { content: comment.trim() });
                    setComment("");
                    setCommentFilter("all");
                    onChanged();
                    toast.success("Comment added");
                    setTimeout(() => {
                      commentsListRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                    }, 100);
                  } catch (err) {
                    toast.error(errorMessage(err));
                  }
                }
              }}
            />
            <Button
              size="sm"
              variant="secondary"
              className="h-8 px-3 text-xs cursor-pointer shrink-0"
              disabled={!comment.trim()}
              onClick={async () => {
                if (!comment.trim()) return;
                try {
                  await post(`/api/videos/${video.id}/beats/${beat.id}/comments`, { content: comment.trim() });
                  setComment("");
                  setCommentFilter("all");
                  onChanged();
                  toast.success("Comment added");
                  setTimeout(() => {
                    commentsListRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                  }, 100);
                } catch (err) {
                  toast.error(errorMessage(err));
                }
              }}
            >
              Post
            </Button>
          </div>
        </div>
      )}

      {/* --- Collapsible Story Block (Director's Notes & Script) --- */}
      <div className="rounded-lg border border-border bg-muted/20 overflow-hidden transition-all text-xs">
        <div
          onClick={() => setScriptExpanded((prev) => !prev)}
          className="flex items-center justify-between px-2.5 py-1.5 bg-muted/40 hover:bg-muted/70 cursor-pointer transition-colors select-none"
        >
          <span className="font-semibold uppercase tracking-wider text-[11px] text-muted-foreground flex items-center gap-1.5">
            <FileText className="size-3 text-muted-foreground" />
            <span>Director&apos;s Production Script &amp; Directing Notes</span>
            <span className="text-[10px] font-mono text-muted-foreground/80">
              ({(script || directorNotes).trim().split(/\s+/).filter(Boolean).length} words)
            </span>
          </span>
          <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 flex items-center gap-1">
            {scriptExpanded ? (
              <>
                <ChevronsDownUp className="size-3" />
                <span>Collapse Script</span>
              </>
            ) : (
              <>
                <ChevronsUpDown className="size-3" />
                <span>Expand Full Script</span>
              </>
            )}
          </span>
        </div>

        {!scriptExpanded ? (
          <div
            onClick={() => setScriptExpanded(true)}
            className="px-3 py-2 text-xs text-foreground/80 font-mono line-clamp-3 whitespace-pre-wrap cursor-pointer hover:bg-muted/50 transition-colors leading-relaxed border-t border-border/40"
            title="Click to expand full production script and director notes"
          >
            {(script || directorNotes).trim() || "No script or staging notes. Click to add..."}
          </div>
        ) : (
          <div className="p-2.5 space-y-1.5 border-t border-border/40 bg-muted/20">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground px-0.5">
              <span className="font-semibold text-muted-foreground font-mono text-[10px] uppercase tracking-wider">Screenplay Staging, Action, Dialogue &amp; Directing Cues</span>
              <span className="text-[10px] italic">Autosaves on blur</span>
            </div>
            <Textarea
              value={script || directorNotes}
              onChange={(e) => {
                setScript(e.target.value);
                setDirectorNotes(e.target.value);
              }}
              onBlur={() => {
                const text = (script || directorNotes).trim();
                if (text !== (beat.scriptText ?? beat.directorNotes ?? "")) {
                  save({ scriptText: text || null, directorNotes: text || null });
                }
              }}
              rows={12}
              placeholder="[SCENE HEADING]\nLOOK: Action & visual staging...\nSOUND: Foley & audio...\nDIALOGUE: Lines & cues...\nDIRECTOR'S NOTES: Staging & assembly..."
              className="font-mono text-xs leading-relaxed bg-background text-foreground border-border/70 focus-visible:ring-1 focus-visible:ring-border resize-y min-h-[220px] p-3 shadow-sm selection:bg-blue-500/30"
            />
          </div>
        )}
      </div>

      {/* --- Full-Width Cinema Stage Viewport --- */}
      <div className="flex flex-col gap-1.5 min-w-0">
        <div
          className={cn(
            "stage-viewport-box relative overflow-hidden rounded-lg border border-border bg-slate-950 shadow-inner flex items-center justify-center w-full",
            format === "9:16" ? "aspect-[9/16] max-h-[540px]" : "aspect-video",
          )}
        >
          {/* Stage Mode Indicator Badge (Top Left) */}
          <div className="pointer-events-none absolute left-2.5 top-2.5 z-20 flex items-center gap-1.5 rounded-md bg-slate-950/85 px-2 py-0.8 text-[10px] font-semibold tracking-wide text-slate-100 border border-white/15 shadow-sm backdrop-blur-md">
            {activeModality === "video" && <Film className="size-3 text-blue-400" />}
            {activeModality === "start_image" && <ImageIcon className="size-3 text-amber-400" />}
            {activeModality === "stop_image" && <Square className="size-3 text-indigo-400" />}
            {activeModality === "audio" && <Volume2 className="size-3 text-emerald-400" />}
            {activeModality === "reference" && <Paperclip className="size-3 text-purple-400" />}
            {viewerMode === "sync" && <Play className="size-3 text-emerald-400 fill-emerald-400" />}
            <span>{modeIndicatorText}</span>
          </div>

          {/* Top Right Theater Preview Button */}
          <div className="absolute right-2.5 top-2.5 z-20 flex items-center gap-1">
            <Button
              size="icon-xs"
              variant="ghost"
              id={`btnTheater-${beat.id}`}
              aria-label="Theater Beat Preview"
              onClick={(e) => {
                e.stopPropagation();
                openTheater();
              }}
              className="bg-black/60 hover:bg-black/80 text-white backdrop-blur-xs cursor-pointer size-7"
              title="Open Theater Preview & Stem Mixer"
            >
              <Maximize2 className="size-3.5" />
            </Button>
          </div>

          {/* Mobile UI Safe Zone Overlay (Shorts / Reels) */}
          {format === "9:16" && showSafeZone && (
            <div className="mobile-safe-zone">
              <div className="safe-zone-top">Top Controls / Camera Notch</div>
              <div className="safe-zone-bottom">Captions &amp; Sound Title Safe Zone</div>
              <div className="safe-zone-right">
                Like / Share
                <br />
                Sidebar
              </div>
            </div>
          )}

          {/* Stage Content Viewport */}
          {viewerMode === "sync" || isPlayingSync ? (
            <BeatPlayer
              key={beat.id}
              beat={beat}
              aspectRatio={format as "16:9" | "9:16"}
              visualTake={displayedTake}
              audioTakes={effectiveAudios}
              playing={true}
              className="w-full h-full border-0"
              onPlayingChange={(p) => {
                if (!p) {
                  if (onTogglePlayBeat) onTogglePlayBeat();
                  setViewerMode(defaultMode);
                }
              }}
              onExpand={() => {
                openTheater();
              }}
              onVideoAudioMutedChange={(muted) => void persistVideoMute(displayedTake, muted)}
            />
          ) : activeModality === "audio" ? (
            <StageAudioDesk
              beat={beat}
              approvedAudios={effectiveAudios}
              allAudios={allAudios}
              onAddAudio={() => onAddTake(beat, "audio")}
            />
          ) : activeModality === "reference" ? (
            <StageReferenceMoodboard
              activeReferences={activeReferences}
              allReferences={candidateReferences}
              onAddReference={() => onAddTake(beat, "reference")}
              onOpenDrawer={() => setOpenDrawer("reference")}
              onPreviewTake={(t) => setPreviewReferenceTake(t)}
            />
          ) : displayedTake ? (
            <div className="relative h-full w-full group">
              <MediaPreview key={displayedTake.id} asset={displayedTake.asset} controls={true} muted={Boolean(displayedTake.muted)} />
            </div>
          ) : (
            <div className="stage-empty-state flex h-full w-full flex-col items-center justify-center p-6 text-center text-slate-300 bg-gradient-to-b from-slate-900 to-slate-950">
              <div className="size-10 mb-2 rounded-full bg-slate-800/80 border border-slate-700 flex items-center justify-center text-slate-400">
                {activeModality === "video" && <Film className="size-5 text-blue-400/80" />}
                {activeModality === "start_image" && <ImageIcon className="size-5 text-amber-400/80" />}
                {activeModality === "stop_image" && <Square className="size-5 text-indigo-400/80" />}
              </div>
              <span className="stage-empty-title font-bold text-sm text-slate-100">
                {activeModality === "video"
                  ? "No Active Video Selected"
                  : activeModality === "start_image"
                    ? "No Active Start Plate"
                    : "No Stop Plate (Cut-to-cut)"}
              </span>
              <span className="stage-empty-desc text-xs text-slate-400 max-w-xs mt-0.5 mb-3 leading-relaxed">
                {activeModality === "video"
                  ? "Select a video take from the drawer below or generate a new render"
                  : activeModality === "start_image"
                    ? "Select Frame 1 keyframe image or pick an asset from your library"
                    : "Optional end frame for dual-frame camera motion transitions"}
              </span>
              <button
                type="button"
                onClick={() =>
                  onAddTake(
                    beat,
                    activeModality === "start_image"
                      ? "start_image"
                      : activeModality === "stop_image"
                        ? "stop_image"
                        : "video",
                  )
                }
                className="stage-empty-action inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-md bg-white/10 hover:bg-blue-600 border border-white/20 hover:border-blue-600 text-white transition-all cursor-pointer shadow-xs"
              >
                <Plus className="size-3" />
                <span>+ Pick from Library</span>
              </button>
            </div>
          )}
        </div>

        {/* Active Take Metadata Bar */}
        {displayedTake && (
          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-md border border-border/80 bg-muted/30 px-2.5 py-1 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles className="size-3 text-amber-500 shrink-0" />
              <span className="font-semibold text-foreground truncate text-[11px]">
                Take #{displayedTake.takeNumber}
              </span>
              {displayedTake.isActive && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                  ★ Active
                </span>
              )}
              {displayedTake.asset.generatorModel && (
                <span className="rounded bg-background px-1.5 py-0.5 border border-border/60 text-[10px] text-foreground/80 shrink-0">
                  {displayedTake.asset.generatorModel}
                </span>
              )}
              {displayedTake.asset.seed && (
                <span className="rounded bg-background px-1 py-0.5 border border-border/60 text-[9px] font-mono text-muted-foreground shrink-0">
                  seed:{displayedTake.asset.seed}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              {displayedTake.asset.mediaType === "video" && (
                <VideoAudioControl key={displayedTake.id} take={displayedTake} onChanged={onChanged} />
              )}
              {displayedTake.asset.prompt && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(displayedTake!.asset.prompt!);
                    toast.success("Generation prompt copied");
                  }}
                  className="inline-flex items-center gap-1 rounded bg-background px-1.5 py-0.5 text-[10px] border border-border/60 text-muted-foreground hover:text-foreground cursor-pointer transition-colors shrink-0"
                  title="Copy full generation prompt"
                >
                  <Copy className="size-2.5" /> Copy Prompt
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* --- 5 Segmented Modality Tabs (Under Stage) --- */}
      <div className="flex items-center gap-1.5 border-t border-border/50 pt-2 text-xs">
        {/* Tab 1: Start Img */}
        <button
          type="button"
          onClick={() => toggleDrawer("start_image")}
          className={cn(
            "viewer-tab-btn flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium transition-all cursor-pointer border",
            openDrawer === "start_image"
              ? "bg-amber-500/10 border-amber-500 text-amber-700 dark:text-amber-300 font-bold shadow-xs"
              : "bg-muted/30 border-border text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
          title="Start Plate (Frame 1 Keyframe)"
        >
          <ImageIcon className="size-3 text-amber-500" />
          <span>Start Img</span>
          <span className="badge-count px-1.5 py-0.2 rounded text-[10px] font-mono bg-muted text-muted-foreground">
            {candidateStarts.length}
          </span>
        </button>

        {/* Tab 2: Stop Img */}
        <button
          type="button"
          onClick={() => toggleDrawer("stop_image")}
          className={cn(
            "viewer-tab-btn flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium transition-all cursor-pointer border",
            openDrawer === "stop_image"
              ? "bg-indigo-500/10 border-indigo-500 text-indigo-700 dark:text-indigo-300 font-bold shadow-xs"
              : "bg-muted/30 border-border text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
          title="Stop Plate (Frame N Keyframe)"
        >
          <Square className="size-3 text-indigo-500" />
          <span>Stop Img</span>
          <span className="badge-count px-1.5 py-0.2 rounded text-[10px] font-mono bg-muted text-muted-foreground">
            {candidateStops.length}
          </span>
        </button>

        {/* Tab 3: Video */}
        <button
          type="button"
          onClick={() => toggleDrawer("video")}
          className={cn(
            "viewer-tab-btn flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium transition-all cursor-pointer border",
            openDrawer === "video"
              ? "bg-blue-500/10 border-blue-500 text-blue-700 dark:text-blue-300 font-bold shadow-xs"
              : "bg-muted/30 border-border text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
          title="Video Renders"
        >
          <Film className="size-3 text-blue-500" />
          <span>Video</span>
          <span className="badge-count px-1.5 py-0.2 rounded text-[10px] font-mono bg-muted text-muted-foreground">
            {candidateVideos.length}
          </span>
        </button>

        {/* Tab 4: Audio */}
        <button
          type="button"
          onClick={() => toggleDrawer("audio")}
          className={cn(
            "viewer-tab-btn flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium transition-all cursor-pointer border",
            openDrawer === "audio"
              ? "bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-bold shadow-xs"
              : "bg-muted/30 border-border text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
          title="Attached Audio Files & Stems"
        >
          <Volume2 className="size-3 text-emerald-500" />
          <span>Audio</span>
          <span className="badge-count px-1.5 py-0.2 rounded text-[10px] font-mono bg-muted text-muted-foreground">
            {approvedAudios.length}/{allAudios.length}
          </span>
        </button>

        {/* Tab 5: Refs */}
        <button
          type="button"
          onClick={() => toggleDrawer("reference")}
          className={cn(
            "viewer-tab-btn flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium transition-all cursor-pointer border",
            openDrawer === "reference"
              ? "bg-purple-500/10 border-purple-500 text-purple-700 dark:text-purple-300 font-bold shadow-xs"
              : "bg-muted/30 border-border text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
          title="Reference Assets"
        >
          <Paperclip className="size-3 text-purple-500" />
          <span>Refs</span>
          <span className="badge-count px-1.5 py-0.2 rounded text-[10px] font-mono bg-muted text-muted-foreground">
            {activeReferences.length}/{candidateReferences.length}
          </span>
        </button>
      </div>

      {/* --- Audition Drawer (Expands below tabs when active) --- */}
      <TakeBin
        beat={beat}
        openDrawer={openDrawer}
        onCloseDrawer={() => setOpenDrawer(null)}
        format={format}
        previewTakeId={previewTake?.id ?? null}
        onPreview={setPreviewTake}
        onPreviewReferenceTake={(t) => setPreviewReferenceTake(t)}
        onChanged={onChanged}
        onAddTake={(cat) => onAddTake(beat, cat)}
        onSelectViewerMode={(mode) => setViewerMode(mode)}
      />

      {theaterOpen && (
        <BeatPreviewDialog
          open={theaterOpen}
          onOpenChange={setTheaterOpen}
          beat={beat}
          video={video}
          onChanged={onChanged}
        />
      )}

      {previewReferenceTake && (
        <ReferencePreviewDialog
          take={previewReferenceTake}
          allReferences={candidateReferences}
          open={Boolean(previewReferenceTake)}
          onOpenChange={(open) => !open && setPreviewReferenceTake(null)}
          onSelectTake={(take) => setPreviewReferenceTake(take)}
          onToggleActive={handleToggleReferenceActive}
          onUpdateNotes={handleUpdateReferenceNotes}
        />
      )}
    </article>
  );
}
