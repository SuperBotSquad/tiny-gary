"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { toast } from "sonner";
import { ArrowLeft, ChevronDown, ClipboardPaste, EyeOff, Image as ImageIcon, Keyboard, LayoutList, ListVideo, MessageSquare, Play, RefreshCw, Rows3, Video as VideoIcon } from "lucide-react";
import { isTrackAudio, type AssemblyDTO, type AssetDTO, type BeatDTO, type TrackDTO, type VideoFullDTO } from "@/lib/types";
import { timelineMatchesBeats } from "@/lib/beat-visual";
import { jobFingerprint, timelineFingerprint } from "@/lib/timeline-fingerprint";
import { api, del, errorMessage, patch, post } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePlayback } from "@/components/editor/use-playback";
import { FlowView } from "@/components/editor/flow-view";
import { Timeline } from "@/components/editor/timeline";
import { PreviewMonitor } from "@/components/editor/preview-monitor";
import { AssemblyPanel } from "@/components/editor/assembly-panel";
import { CommentThread, useOpenCommentCount } from "@/components/studio/comment-thread";
import { ShortcutsDialog } from "@/components/editor/shortcuts-dialog";
import { ScriptImportDialog } from "@/components/editor/script-import-dialog";
import { RetakeDialog } from "@/components/editor/retake-dialog";
import { AssetPicker } from "@/components/media/asset-picker";
import { StatusPill } from "@/components/studio/status-pill";
import { HelpTip } from "@/components/studio/help-tip";
import { EmptyState } from "@/components/studio/empty-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";

import type { TakeCategory } from "@/components/editor/take-bin";

type View = "flow" | "filmstrip";
type Picker = { kind: "take"; beat: BeatDTO; category?: TakeCategory } | { kind: "clip"; track: TrackDTO } | null;

const VIDEO_STATUSES = ["draft", "in_progress", "needs_review", "needs_retake", "approved", "rendered", "done", "published", "archived", "dead"];

function isTypingTarget(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export function Editor({ videoId }: { videoId: string }) {
  const { data: video, mutate, error } = useSWR<VideoFullDTO>(`/api/videos/${videoId}`, {
    refreshInterval: (data) => {
      const isJobRunning = data?.assemblies?.some((a) => a.status === "queued" || a.status === "processing");
      return isJobRunning ? 3000 : 0;
    },
  });
  const [view, setView] = useState<View>("flow");
  const [selectedBeatId, setSelectedBeatId] = useState<string | null>(null);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [pps, setPps] = useState(40);
  const [safeZone, setSafeZone] = useState(false);
  // Live composes the current timeline from source media; Proxy plays the last *rendered* draft, which
  // goes stale as soon as a take changes, so Live is the default and Proxy is an explicit choice.
  const [mode, setMode] = useState<"live" | "proxy">("live");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const openVideoComments = useOpenCommentCount(`/api/videos/${videoId}/comments`);
  const [scriptOpen, setScriptOpen] = useState(false);
  const [retakeBeat, setRetakeBeat] = useState<BeatDTO | null>(null);
  const [picker, setPicker] = useState<Picker>(null);
  const [flowPreviewOpen, setFlowPreviewOpen] = useState(false);
  const [rebuildingTimeline, setRebuildingTimeline] = useState(false);

  const fps = video?.fps ?? 30;
  const timelineEnd = useMemo(
    () => (video ? video.timelineTracks.flatMap((t) => t.clips).reduce((m, c) => Math.max(m, c.startTime + c.duration), 0) : 0),
    [video],
  );
  const duration = Math.max(timelineEnd, video?.targetDuration ?? 0, 1);
  const playback = usePlayback(duration, fps);
  const refresh = useCallback(() => void mutate(), [mutate]);

  const latestPreviewJob = video?.assemblies.find((a) => (a.type === "preview_proxy" || a.type === "master_export") && a.status === "completed") ?? null;
  const latestPreview = latestPreviewJob?.outputUrl ?? null;

  // The stored timeline drifts from the beats whenever a take is selected, muted or trimmed without a
  // rebuild. Only videos with at least one selection are rebuilt automatically: a hand-built timeline
  // on an unprepped video is left alone.
  const timelineDrifted = (v: VideoFullDTO) =>
    v.beats.some((b) => b.takes.some((tk) => tk.isActive)) && !timelineMatchesBeats(v.beats, v.timelineTracks);

  // A rendered draft is only "current" when it was rendered from the timeline exactly as it is now
  // (same clips, trims, volumes, track mutes) and the timeline itself still matches the beats.
  const currentFingerprint = useMemo(() => (video ? timelineFingerprint(video.timelineTracks) : ""), [video]);
  const previewStale =
    !video || !latestPreviewJob || jobFingerprint(latestPreviewJob) !== currentFingerprint || timelineDrifted(video);

  const ensureTimelineCurrent = useCallback(async (): Promise<void> => {
    if (!video || !timelineDrifted(video)) return;
    await post(`/api/videos/${video.id}/timeline/from-beats`, { clear: true });
    await mutate();
    toast.info("Timeline rebuilt from the current beat selections");
  }, [video, mutate]);

  // Render a fresh 720p draft of the timeline the Live monitor plays and resolve with its URL.
  const renderPreview = useCallback(async (): Promise<string | null> => {
    if (!video) return null;
    await ensureTimelineCurrent();
    const job = await post<AssemblyDTO>(`/api/videos/${video.id}/assembly`, { type: "preview_proxy" });
    toast.info("Rendering a fresh preview draft…");
    const deadline = Date.now() + 15 * 60 * 1000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      const jobs = await api<AssemblyDTO[]>(`/api/videos/${video.id}/assemblies`);
      const current = jobs.find((j) => j.id === job.id);
      if (current?.status === "completed" && current.outputUrl) {
        await mutate();
        toast.success("Preview draft rendered");
        return current.outputUrl;
      }
      if (current?.status === "failed") throw new Error(current.errorMsg ?? "Preview render failed");
    }
    throw new Error("Preview render timed out");
  }, [video, ensureTimelineCurrent, mutate]);
  const selectedClip = video?.timelineTracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) ?? null;
  const selectedBeat = video?.beats.find((b) => b.id === selectedBeatId) ?? null;
  const highlightAssetId = useMemo(() => {
    if (!selectedBeat) return null;
    const active = selectedBeat.takes.find((t) => t.isActive && t.asset.mediaType !== "audio") ?? selectedBeat.takes.find((t) => t.isActive);
    return active?.assetId ?? null;
  }, [selectedBeat]);

  // Selection sync: a selected clip selects the beat that owns its asset as an active take.
  const selectClip = useCallback(
    (id: string | null) => {
      setSelectedClipId(id);
      if (!id || !video) return;
      const clip = video.timelineTracks.flatMap((t) => t.clips).find((c) => c.id === id);
      const beat = clip ? video.beats.find((b) => b.takes.some((t) => t.isActive && t.assetId === clip.assetId)) : null;
      if (beat) setSelectedBeatId(beat.id);
    },
    [video],
  );

  const toggleView = useCallback(() => {
    setView((v) => {
      const next = v === "flow" ? "filmstrip" : "flow";
      if (next === "filmstrip") {
        if (video && video.timelineTracks.every((t) => t.clips.length === 0) && video.beats.some((b) => b.takes.some((tk) => tk.isActive))) {
          void post(`/api/videos/${video.id}/timeline/from-beats`, { clear: true }).then(() => refresh()).catch(() => {});
        }
      }
      if (next === "flow" && selectedBeatId) {
        setTimeout(() => document.getElementById(`beat-${selectedBeatId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
      }
      return next;
    });
  }, [selectedBeatId, video, refresh]);

  const commitClip = useCallback(
    async (id: string, body: Record<string, unknown>) => {
      try {
        await patch(`/api/timeline/clips/${id}`, body);
        refresh();
      } catch (err) {
        toast.error(errorMessage(err));
      }
    },
    [refresh],
  );

  const deleteClip = useCallback(
    async (id: string) => {
      try {
        await del(`/api/timeline/clips/${id}`);
        setSelectedClipId(null);
        toast.success("Removed clip from timeline");
        refresh();
      } catch (err) {
        toast.error(errorMessage(err));
      }
    },
    [refresh],
  );

  const handleAddTrack = useCallback(
    async (kind: "video" | "audio") => {
      if (!video) return;
      try {
        const isAudio = kind === "audio";
        const prefix = isAudio ? "A" : "V";
        const nums = video.timelineTracks
          .map((t) => {
            const m = t.trackType.match(new RegExp(`^${prefix}(\\d+)`, "i"));
            return m ? parseInt(m[1], 10) : 0;
          })
          .filter((n) => n > 0);
        const nextNum = nums.length > 0 ? Math.max(...nums) + 1 : isAudio ? 3 : 3;
        const trackType = isAudio ? `A${nextNum}_AUDIO` : `V${nextNum}_OVERLAY`;
        const name = isAudio ? `Audio Track ${nextNum}` : `Video Track ${nextNum}`;
        await post("/api/timeline/tracks", {
          videoId: video.id,
          trackType,
          name,
          order: video.timelineTracks.length + 1,
        });
        toast.success(`Added ${name}`);
        refresh();
      } catch (err) {
        toast.error(errorMessage(err));
      }
    },
    [video, refresh],
  );

  const handleDeleteTrack = useCallback(
    async (track: TrackDTO) => {
      if (track.clips.length > 0 && !confirm(`Track "${track.name}" has ${track.clips.length} clip(s). Delete track and its clips?`)) {
        return;
      }
      try {
        await del(`/api/timeline/tracks/${track.id}`);
        toast.success(`Deleted track "${track.name}"`);
        refresh();
      } catch (err) {
        toast.error(errorMessage(err));
      }
    },
    [refresh],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        toggleView();
        return;
      }
      if (e.key === "Escape") {
        setSelectedClipId(null);
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        playback.toggle();
        return;
      }
      const k = e.key.toLowerCase();
      if (k === "j") return playback.shuttle("J");
      if (k === "k") return playback.shuttle("K");
      if (k === "l") return playback.shuttle("L");
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        return e.shiftKey ? playback.setTime(playback.time - 1) : playback.step(-1);
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        return e.shiftKey ? playback.setTime(playback.time + 1) : playback.step(1);
      }
      if (e.key === "Home") return playback.setTime(0);
      if (e.key === "End") return playback.setTime(duration);
      if (view !== "filmstrip" || !selectedClip) return;
      const t = playback.time;
      if (k === "i") {
        const delta = t - selectedClip.startTime;
        const isImage = selectedClip.asset.mediaType === "image";
        if (delta >= (isImage ? -Infinity : -selectedClip.inPoint) && delta < selectedClip.duration - 0.1) {
          void commitClip(selectedClip.id, {
            startTime: Math.max(0, t),
            inPoint: isImage ? 0 : selectedClip.inPoint + delta,
            duration: selectedClip.duration - delta,
          });
        } else toast.message("In-point must stay within the clip's source media");
      } else if (k === "o") {
        const nd = t - selectedClip.startTime;
        if (nd >= 0.1) void commitClip(selectedClip.id, { duration: nd });
        else toast.message("Out-point must be after the clip start");
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        void (async () => {
          try {
            await del(`/api/timeline/clips/${selectedClip.id}`);
            setSelectedClipId(null);
            refresh();
          } catch (err) {
            toast.error(errorMessage(err));
          }
        })();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playback, toggleView, view, selectedClip, duration, commitClip, refresh]);

  async function onPick(asset: AssetDTO) {
    if (!picker || !video) return;
    try {
      if (picker.kind === "take") {
        const cat = picker.category;
        const tag =
          cat === "reference"
            ? "ref_character"
            : cat ??
              (asset.mediaType === "image"
                ? "start_image"
                : asset.mediaType === "audio"
                  ? "audio"
                  : "video");
        await post(`/api/beats/${picker.beat.id}/takes`, {
          assetId: asset.id,
          tag,
          label: cat === "reference" ? "Character" : undefined,
          isActive: true,
          volumeDb: tag === "audio" ? 0.0 : undefined,
        });
        toast.success(`Added ${asset.name} as ${tag.replace("_", " ")} on ${picker.beat.title ?? `Beat ${picker.beat.order}`}`);
      } else {
        const dur = asset.mediaType === "image" ? 5 : asset.duration ?? 5;
        await post("/api/timeline/clips", { trackId: picker.track.id, assetId: asset.id, startTime: Math.round(playback.time * fps) / fps, duration: dur, inPoint: 0, outPoint: dur });
        toast.success(`Placed ${asset.name} on ${picker.track.name}`);
      }
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPicker(null);
    }
  }

  async function layoutFromBeats() {
    if (!video) return;
    const hasClips = video.timelineTracks.some((t) => t.trackType === "V1_MAIN_VIDEO" || t.trackType === "A1_DIALOGUE").valueOf() && video.timelineTracks.some((t) => (t.trackType === "V1_MAIN_VIDEO" || t.trackType === "A1_DIALOGUE") && t.clips.length > 0);
    if (hasClips && !confirm("Replace the current V1 and A1 clips with the active takes of each beat?")) return;
    try {
      const res = await post<{ placed: number }>(`/api/videos/${video.id}/timeline/from-beats`, { clear: true });
      toast.success(`Placed ${res.placed} clip${res.placed === 1 ? "" : "s"} from beats`);
      setView("filmstrip");
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function bulkSelect(mediaType: "video" | "image") {
    if (!video) return;
    const label = mediaType === "video" ? "video takes" : "starter plates";
    try {
      const res = await post<{ ok: boolean; count: number }>(`/api/videos/${video.id}/takes/select`, { mediaType });
      toast.success(`Selected active ${label} on ${res.count} beats`);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function bulkUnselect(mediaType: "video" | "image" | "all") {
    if (!video) return;
    const label = mediaType === "all" ? "all visual takes" : mediaType === "video" ? "video takes" : "starter images";
    try {
      const res = await post<{ ok: boolean; count: number }>(`/api/videos/${video.id}/takes/unselect`, { mediaType });
      toast.success(`Deactivated active ${label} (${res.count} takes)`);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  useEffect(() => {
    if (error && video) {
      toast.error(`Background refresh failed: ${errorMessage(error)}`, { id: "bg-refresh-error" });
    }
  }, [error, video]);

  if (error && !video) {
    return (
      <div className="p-6">
        <EmptyState title="Video not found" description={errorMessage(error)} action={<Button asChild><Link href="/">Back to projects</Link></Button>} />
      </div>
    );
  }
  if (!video) return <div className="p-6 text-sm text-muted-foreground">Loading editor…</div>;

  return (
    <div className="flex h-full flex-col min-w-0 overflow-hidden">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 shrink-0">
        <Button asChild variant="ghost" size="icon-sm">
          <Link href={`/projects/${video.projectId}`} aria-label="Back to project">
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0">
          <div className="text-[11px] text-muted-foreground">{video.project.title}</div>
          <h1 className="truncate text-base font-semibold leading-tight">{video.title}</h1>
        </div>
        <Badge variant="outline">{video.aspectRatio}</Badge>
        <Badge variant="outline">{fps} fps</Badge>
        <Select
          value={video.status}
          onValueChange={async (v) => {
            try {
              await patch(`/api/videos/${video.id}`, { status: v });
              refresh();
            } catch (err) {
              toast.error(errorMessage(err));
            }
          }}
        >
          <SelectTrigger size="sm" className="h-6 w-auto gap-1 border-0 bg-transparent px-0 shadow-none">
            <StatusPill status={video.status} />
          </SelectTrigger>
          <SelectContent position="popper">
            {VIDEO_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s.replace(/_/g, " ")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <HelpTip tip="Comments on the whole video (comments on one beat are on its card)">
          <Button
            size="sm"
            variant="outline"
            className={cn("h-7 gap-1.5 text-xs", openVideoComments > 0 && "border-amber-500/60 text-amber-600 dark:text-amber-300")}
            onClick={() => setCommentsOpen(true)}
          >
            <MessageSquare className="size-3.5" /> Comments
            {openVideoComments > 0 && <span className="rounded-full bg-rose-500/20 px-1.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">{openVideoComments}</span>}
          </Button>
        </HelpTip>

        <div className="mx-2 flex items-center rounded-lg bg-muted p-0.5 text-xs">
          <HelpTip tip="Storyboard, script and take auditioning" shortcut="Tab">
            <button type="button" onClick={() => setView("flow")} className={cn("inline-flex items-center gap-1 rounded-md px-2.5 py-1", view === "flow" ? "bg-background shadow" : "text-muted-foreground")}>
              <Rows3 className="size-3.5" /> Flow View
            </button>
          </HelpTip>
          <HelpTip tip="Multi-track timeline, trimming and preview" shortcut="Tab">
            <button
              type="button"
              onClick={() => {
                if (video && video.timelineTracks.every((t) => t.clips.length === 0) && video.beats.some((b) => b.takes.some((tk) => tk.isActive))) {
                  void post(`/api/videos/${video.id}/timeline/from-beats`, { clear: true }).then(() => refresh()).catch(() => {});
                }
                setView("filmstrip");
              }}
              className={cn("inline-flex items-center gap-1 rounded-md px-2.5 py-1", view === "filmstrip" ? "bg-background shadow" : "text-muted-foreground")}
            >
              <ListVideo className="size-3.5" /> Filmstrip View
            </button>
          </HelpTip>
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <DropdownMenu>
            <HelpTip tip="Stage View: quickly switch board between video takes, starter plates, or clean storyboard">
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="gap-1.5 font-medium">
                  <EyeOff className="size-3.5" /> Stage View <ChevronDown className="size-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
            </HelpTip>
            <DropdownMenuContent align="end" className="w-64">
              <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Display Stage
              </div>
              <DropdownMenuItem onClick={() => bulkSelect("video")} className="cursor-pointer gap-2 font-medium">
                <VideoIcon className="size-4 text-blue-400" />
                <div className="flex flex-col">
                  <span>Show All Videos</span>
                  <span className="text-[10px] font-normal text-muted-foreground">Activate approved/latest video takes</span>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => bulkSelect("image")} className="cursor-pointer gap-2 font-medium">
                <ImageIcon className="size-4 text-amber-400" />
                <div className="flex flex-col">
                  <span>Show Starter Plates</span>
                  <span className="text-[10px] font-normal text-muted-foreground">Activate starter images across beats</span>
                </div>
              </DropdownMenuItem>
              <div className="my-1 border-t border-border" />
              <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Clear / Unselect
              </div>
              <DropdownMenuItem onClick={() => bulkUnselect("video")} className="cursor-pointer gap-2">
                <EyeOff className="size-4 text-blue-300" />
                <div className="flex flex-col">
                  <span>Unselect All Videos</span>
                  <span className="text-[10px] text-muted-foreground">Clear video takes (reveal starter plates)</span>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => bulkUnselect("all")} className="cursor-pointer gap-2 text-red-400 focus:text-red-300">
                <EyeOff className="size-4 text-red-400" />
                <div className="flex flex-col">
                  <span>Clear All Visuals</span>
                  <span className="text-[10px] text-muted-foreground">Empty storyboard (clean placeholders)</span>
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <HelpTip tip="Paste raw script text; blank lines become beats">
            <Button size="sm" variant="outline" onClick={() => setScriptOpen(true)}>
              <ClipboardPaste /> Paste Script
            </Button>
          </HelpTip>
          <HelpTip tip="Lay the active take of every beat onto V1/A1 in order (POST /timeline/from-beats)">
            <Button size="sm" variant="outline" onClick={layoutFromBeats} disabled={!video.beats.some((b) => b.takes.some((t) => t.isActive))}>
              <LayoutList /> Beats → Timeline
            </Button>
          </HelpTip>
          <HelpTip tip="Keyboard shortcuts" shortcut="?">
            <Button size="icon-sm" variant="ghost" onClick={() => setShortcutsOpen(true)} aria-label="Keyboard shortcuts">
              <Keyboard />
            </Button>
          </HelpTip>
        </div>
      </header>

      {view === "flow" ? (
        <div className="studio-scroll flex-1 overflow-y-auto overflow-x-hidden p-4 min-w-0">
          <FlowView
            video={video}
            selectedBeatId={selectedBeatId}
            onSelectBeat={setSelectedBeatId}
            onChanged={refresh}
            onPasteScript={() => setScriptOpen(true)}
            onAddTake={(beat, category) => setPicker({ kind: "take", beat, category })}
            onFlag={setRetakeBeat}
            onPreview={async () => {
              // Preview Whole Video plays the beats as currently selected: if the stored timeline no longer
              // matches them (visual order, video mute / dB, stems), rebuild it before opening.
              try {
                await ensureTimelineCurrent();
              } catch (err) {
                toast.error(errorMessage(err));
              }
              playback.setPlaying(false);
              playback.setTime(0);
              setMode("live");
              setFlowPreviewOpen(true);
            }}
          />
        </div>
      ) : (
        <div className="flex flex-1 flex-col min-w-0 max-w-full overflow-hidden p-3 gap-3">
          {/* Top Row: Preview Monitor (left) + Assembly Panel (right) */}
          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-3 min-w-0 max-w-full overflow-hidden">
            <div className="min-w-0 min-h-0 flex flex-col overflow-hidden">
              <PreviewMonitor
                video={video}
                time={playback.time}
                playing={playback.playing}
                rate={playback.rate}
                duration={duration}
                fps={fps}
                mode={mode}
                setMode={setMode}
                safeZone={safeZone}
                setSafeZone={setSafeZone}
                latestPreviewUrl={latestPreview}
                latestPreviewPoster={latestPreviewJob?.posterUrl ?? null}
                previewStale={previewStale}
                onRenderPreview={renderPreview}
                onTogglePlay={playback.toggle}
                onStep={playback.step}
                onSeek={playback.setTime}
              />
            </div>
            <div className="hidden lg:flex min-w-0 min-h-0 flex-col overflow-hidden">
              <AssemblyPanel video={video} onChanged={refresh} />
            </div>
          </div>
          {/* Bottom Row: Timeline */}
          <div className="min-h-0 h-[260px] shrink-0 min-w-0 max-w-full overflow-hidden">
            <Timeline
              video={video}
              duration={duration}
              time={playback.time}
              fps={fps}
              pps={pps}
              setPps={setPps}
              selectedClipId={selectedClipId}
              highlightAssetId={highlightAssetId}
              onSeek={(t) => {
                playback.setPlaying(false);
                playback.setTime(t);
              }}
              onSelectClip={selectClip}
              onChanged={refresh}
              onAddClip={(track) => setPicker({ kind: "clip", track })}
              onDeleteClip={deleteClip}
              onAddTrack={handleAddTrack}
              onDeleteTrack={handleDeleteTrack}
            />
          </div>
        </div>
      )}

      <Dialog open={flowPreviewOpen} onOpenChange={setFlowPreviewOpen}>
        <DialogContent className="sm:max-w-[96vw] max-w-[96vw] w-[96vw] h-[92vh] max-h-[94vh] flex flex-col p-4 bg-background border border-border shadow-2xl rounded-2xl">
          <DialogHeader className="shrink-0 flex flex-row items-center justify-between gap-3 pb-2 pr-8 border-b border-border">
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <Play className="size-4 text-emerald-600 fill-current" /> Full Video Preview — {video.title}
            </DialogTitle>
            <HelpTip tip="Re-lay out the timeline from the current beats (active takes, stems, durations). Replaces any manual Filmstrip edits on this timeline.">
              <Button
                size="sm"
                variant="outline"
                disabled={rebuildingTimeline}
                onClick={async () => {
                  setRebuildingTimeline(true);
                  playback.setPlaying(false);
                  playback.setTime(0);
                  try {
                    await post(`/api/videos/${video.id}/timeline/from-beats`, { clear: true });
                    await refresh();
                    toast.success("Timeline rebuilt from beats");
                  } catch (err) {
                    toast.error(errorMessage(err));
                  } finally {
                    setRebuildingTimeline(false);
                  }
                }}
              >
                <RefreshCw className={cn("size-3.5", rebuildingTimeline && "animate-spin")} /> Rebuild from beats
              </Button>
            </HelpTip>
          </DialogHeader>
          <div className="mt-2 flex-1 min-h-0 h-full w-full flex flex-col overflow-hidden">
            <PreviewMonitor
              video={video}
              time={playback.time}
              playing={playback.playing}
              rate={playback.rate}
              duration={duration}
              fps={fps}
              mode={mode}
              setMode={setMode}
              safeZone={safeZone}
              setSafeZone={setSafeZone}
              latestPreviewUrl={latestPreview}
              latestPreviewPoster={latestPreviewJob?.posterUrl ?? null}
              previewStale={previewStale}
              onRenderPreview={renderPreview}
              onTogglePlay={playback.toggle}
              onStep={playback.step}
              onSeek={playback.setTime}
            />
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={commentsOpen} onOpenChange={setCommentsOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{video.title}</DialogTitle>
          </DialogHeader>
          <CommentThread endpoint={`/api/videos/${video.id}/comments`} scope="video" />
        </DialogContent>
      </Dialog>
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      <ScriptImportDialog open={scriptOpen} onOpenChange={setScriptOpen} videoId={video.id} hasBeats={video.beats.length > 0} onImported={refresh} />
      <RetakeDialog open={Boolean(retakeBeat)} onOpenChange={(o) => !o && setRetakeBeat(null)} videoId={video.id} beat={retakeBeat} onDone={refresh} />
      <AssetPicker
        open={Boolean(picker)}
        onOpenChange={(o) => !o && setPicker(null)}
        projectId={video.projectId}
        onPick={onPick}
        title={
          picker?.kind === "take"
            ? picker.category === "start_image"
              ? `Choose Starter Image for ${picker.beat.title ?? `Beat ${picker.beat.order}`}`
              : picker.category === "stop_image"
                ? `Choose Stop Image for ${picker.beat.title ?? `Beat ${picker.beat.order}`}`
                : picker.category === "video"
                  ? `Choose Video Take for ${picker.beat.title ?? `Beat ${picker.beat.order}`}`
                  : picker.category === "audio"
                    ? `Choose Audio Cue for ${picker.beat.title ?? `Beat ${picker.beat.order}`}`
                    : picker.category === "reference"
                      ? `Choose Reference Asset for ${picker.beat.title ?? `Beat ${picker.beat.order}`}`
                      : `Add Take to ${picker.beat.title ?? `Beat ${picker.beat.order}`}`
            : picker?.kind === "clip"
              ? `Place clip on ${picker.track.name}`
              : "Choose an asset"
        }
        description={
          picker?.kind === "take"
            ? picker.category === "start_image"
              ? "Select or upload the Frame 1 keyframe plate for this shot."
              : picker.category === "stop_image"
                ? "Select or upload the optional Frame N end plate for dual-frame keyframing."
                : picker.category === "video"
                  ? "Select a rendered video take for review and editorial assembly."
                  : picker.category === "audio"
                    ? "Select or upload a dialogue stem, Foley sound effect, or music bed."
                    : picker.category === "reference"
                      ? "Attach an image, video, or audio reference to guide character consistency, lighting, or motion."
                      : "Pick from this project's media or the Global Library."
            : undefined
        }
        mediaTypes={
          picker?.kind === "take"
            ? picker.category === "start_image" || picker.category === "stop_image"
              ? ["image"]
              : picker.category === "video"
                ? ["video"]
                : picker.category === "audio"
                  ? ["audio"]
                  : picker.category === "reference"
                    ? ["image", "video", "audio"]
                    : undefined
            : picker?.kind === "clip"
              ? isTrackAudio(picker.track.trackType)
                ? ["audio"]
                : ["video", "image"]
              : undefined
        }
        pickLabel={
          picker?.kind === "take"
            ? picker.category === "start_image"
              ? "Set as Starter Plate"
              : picker.category === "stop_image"
                ? "Set as Stop Plate"
                : picker.category === "video"
                  ? "Add Video Take"
                  : picker.category === "audio"
                    ? "Add Audio Cue"
                    : picker.category === "reference"
                      ? "Add as Reference"
                      : "Add Take"
            : "Place"
        }
      />
    </div>
  );
}
