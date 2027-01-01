"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Film,
  Flag,
  Mic,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import type { BeatDTO, TakeDTO, VideoFullDTO } from "@/lib/types";
import { resolveBeatAudio, resolveBeatVisual } from "@/lib/beat-visual";
import { errorMessage, patch } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { StatusPill } from "@/components/studio/status-pill";
import { BeatPlayer } from "@/components/editor/beat-player";

interface BeatPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  beat: BeatDTO | null;
  video: VideoFullDTO;
  onNavigateBeat?: (beatId: string) => void;
  onChanged?: () => void;
}

export function BeatPreviewDialog({
  open,
  onOpenChange,
  beat,
  video,
  onNavigateBeat,
  onChanged,
}: BeatPreviewDialogProps) {
  const [currentBeatId, setCurrentBeatId] = useState<string | null>(beat?.id ?? null);
  const [stemMutes, setStemMutes] = useState<Record<string, boolean>>({});
  const [stemVolumes, setStemVolumes] = useState<Record<string, number>>({});
  const [activeSolo, setActiveSolo] = useState<string | null>(null);
  // The video's own (baked-in) audio plays by default; the operator can mute it for this preview
  const [videoAudioMuted, setVideoAudioMuted] = useState(false);

  // Synchronize incoming beat prop
  useEffect(() => {
    if (beat?.id) {
      setCurrentBeatId(beat.id);
    }
  }, [beat?.id]);

  // Mix choices are per-beat: reset when stepping to another beat
  useEffect(() => {
    setStemMutes({});
    setStemVolumes({});
    setActiveSolo(null);
  }, [currentBeatId]);

  const beats = video.beats;
  const activeBeat = useMemo(() => {
    if (!currentBeatId) return beat;
    return beats.find((b) => b.id === currentBeatId) ?? beat;
  }, [beats, currentBeatId, beat]);

  const currentIndex = activeBeat ? beats.findIndex((b) => b.id === activeBeat.id) : -1;
  const prevBeat = currentIndex > 0 ? beats[currentIndex - 1] : null;
  const nextBeat = currentIndex >= 0 && currentIndex < beats.length - 1 ? beats[currentIndex + 1] : null;

  const goToPrev = useCallback(() => {
    if (prevBeat) {
      setCurrentBeatId(prevBeat.id);
      onNavigateBeat?.(prevBeat.id);
    }
  }, [prevBeat, onNavigateBeat]);

  const goToNext = useCallback(() => {
    if (nextBeat) {
      setCurrentBeatId(nextBeat.id);
      onNavigateBeat?.(nextBeat.id);
    }
  }, [nextBeat, onNavigateBeat]);

  // Keyboard navigation: left/right arrows step through beats in theater mode
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea") return;

      if (e.key === "ArrowLeft") {
        if (prevBeat) {
          e.preventDefault();
          goToPrev();
        }
      } else if (e.key === "ArrowRight") {
        if (nextBeat) {
          e.preventDefault();
          goToNext();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, prevBeat, nextBeat, goToPrev, goToNext]);

  // Resolve active visual take (prefer approved video take, then any video, then starter plate)
  const activeVisual: TakeDTO | null = useMemo(() => {
    if (!activeBeat) return null;
    return resolveBeatVisual(activeBeat.takes);
  }, [activeBeat]);

  // The take's persisted `muted` flag is the starting point for the preview toggle
  const activeVisualId = activeVisual?.id ?? null;
  const activeVisualMuted = Boolean(activeVisual?.muted);
  useEffect(() => {
    setVideoAudioMuted(activeVisualMuted);
  }, [activeVisualId, activeVisualMuted]);

  // Active audio stems: the same set the timeline lays out (never voice reference training files)
  const activeAudios: TakeDTO[] = useMemo(() => (activeBeat ? resolveBeatAudio(activeBeat.takes) : []), [activeBeat]);

  // Find reference voice/creature takes attached for context
  const referenceAudios = useMemo(() => {
    if (!activeBeat) return [];
    return activeBeat.takes.filter(
      (t) =>
        t.tag === "reference" &&
        (t.asset.mediaType === "audio" || t.label?.toLowerCase().includes("voice reference") || t.label?.toLowerCase().includes("vocal ref")),
    );
  }, [activeBeat]);

  if (!activeBeat) return null;

  // Mirrors BeatPlayer: the video's own audio plays unless the operator mutes it
  const videoAudioOn = !videoAudioMuted;

  const wordCount = (activeBeat.scriptText ?? "").trim().split(/\s+/).filter(Boolean).length;
  const wps = activeBeat.duration > 0 ? (wordCount / activeBeat.duration).toFixed(1) : "0.0";

  const handleSolo = (takeId: string) => {
    if (activeSolo === takeId) {
      setActiveSolo(null);
      setStemMutes({});
    } else {
      setActiveSolo(takeId);
      const mutes: Record<string, boolean> = {};
      activeAudios.forEach((a) => {
        if (a.id !== takeId) mutes[a.id] = true;
      });
      setStemMutes(mutes);
    }
  };

  const toggleStemMute = (takeId: string) => {
    setStemMutes((prev) => ({ ...prev, [takeId]: !prev[takeId] }));
  };

  // Persist the video-audio mute on the take so the beat preview, whole-video preview and render agree
  const persistVideoAudioMuted = async (muted: boolean) => {
    setVideoAudioMuted(muted);
    if (!activeVisual || activeVisual.asset.mediaType !== "video") return;
    try {
      await patch(`/api/takes/${activeVisual.id}`, { muted });
      toast.success(muted ? "Video audio muted — saved on this take" : "Video audio unmuted — saved on this take");
      onChanged?.();
    } catch (err) {
      setVideoAudioMuted(!muted);
      toast.error(errorMessage(err));
    }
  };

  const handleStatusChange = async (status: string) => {
    try {
      await patch(`/api/beats/${activeBeat.id}`, { status });
      onChanged?.();
    } catch {
      // handled
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[95vw] max-w-[95vw] w-[95vw] h-[92vh] max-h-[92vh] flex flex-col p-0 overflow-hidden bg-background/98 backdrop-blur-xl border border-border shadow-2xl rounded-2xl">
        {/* Header Bar */}
        <DialogHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-7 items-center justify-center rounded-md bg-emerald-600/20 text-emerald-300 text-xs font-bold border border-emerald-500/30">
              {activeBeat.order}
            </span>
            <DialogTitle className="text-base font-semibold">
              {activeBeat.title ?? `Beat ${activeBeat.order}`}
            </DialogTitle>
            <span className="text-xs text-muted-foreground font-mono">
              ({activeBeat.duration.toFixed(1)}s)
            </span>
            <StatusPill status={activeBeat.status} />
            {activeBeat.character && (
              <span className="text-[10px] font-mono uppercase font-bold px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border/80">
                {activeBeat.character}
              </span>
            )}
          </div>

          {/* Quick Beat Navigation Controls */}
          <div className="flex items-center gap-2 pr-8">
            <Button
              size="icon-xs"
              variant="outline"
              disabled={!prevBeat}
              onClick={goToPrev}
              title={prevBeat ? `Previous: Beat ${prevBeat.order} (← arrow)` : "At first beat"}
              className="cursor-pointer size-7"
            >
              <ArrowLeft className="size-3.5" />
            </Button>
            <span className="text-xs text-muted-foreground font-medium px-1 select-none">
              Beat {currentIndex + 1} of {beats.length}
            </span>
            <Button
              size="icon-xs"
              variant="outline"
              disabled={!nextBeat}
              onClick={goToNext}
              title={nextBeat ? `Next: Beat ${nextBeat.order} (→ arrow)` : "At last beat"}
              className="cursor-pointer size-7"
            >
              <ArrowRight className="size-3.5" />
            </Button>
            <span className="hidden sm:inline-block text-[10px] font-mono text-muted-foreground/60 border border-border/60 rounded px-1.5 py-0.5 ml-1">
              ← / →
            </span>
          </div>
        </DialogHeader>

        {/* Main Body: Full Theater Split (Cinematic Stage on Left, Inspector on Right) */}
        <div className="flex-1 min-h-0 w-full flex flex-col lg:flex-row gap-4 p-4 overflow-hidden">
          {/* Cinema Stage Player */}
          <div className="flex-1 min-h-0 h-full flex flex-col items-center justify-center bg-black/95 rounded-xl overflow-hidden border border-border/80 shadow-2xl relative">
            <BeatPlayer
              key={activeBeat.id}
              beat={activeBeat}
              visualTake={activeVisual}
              audioTakes={activeAudios}
              aspectRatio={video.aspectRatio as "16:9" | "9:16" | "1:1"}
              autoPlay={true}
              loop={true}
              className="w-full h-full border-0"
              isExpanded={true}
              stemMutes={stemMutes}
              stemVolumes={stemVolumes}
              onStemMuteToggle={toggleStemMute}
              videoAudioMuted={videoAudioMuted}
              onVideoAudioMutedChange={persistVideoAudioMuted}
            />
          </div>

          {/* Right Inspector & Controls Sidebar */}
          <div className="w-full lg:w-96 shrink-0 flex flex-col gap-3 min-h-0 h-full overflow-y-auto bg-card/60 p-3.5 rounded-xl border border-border/80 shadow-sm">
            {/* Visual Plate Status */}
            <div className="rounded-lg border border-border bg-background/80 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-muted-foreground flex items-center gap-1.5">
                  <Film className="size-3.5 text-blue-400" /> Active Visual
                </span>
                <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                  {activeVisual?.asset.mediaType === "video" ? "Video Take" : "Starter Plate"}
                </span>
              </div>
              <div className="text-xs font-medium text-foreground truncate" title={activeVisual?.asset.name}>
                {activeVisual?.label ?? activeVisual?.asset.name ?? "No visual attached"}
              </div>
              {activeVisual?.asset.mediaType === "video" && (
                <div
                  className={cn(
                    "text-[10px] font-medium flex items-center gap-1",
                    videoAudioOn ? "text-emerald-400/90" : "text-muted-foreground",
                  )}
                >
                  {videoAudioOn ? <Volume2 className="size-3" /> : <VolumeX className="size-3" />}{" "}
                  {videoAudioOn
                    ? activeAudios.length > 0
                      ? "Playing the video's own audio together with the stems below"
                      : "Playing the video's own audio"
                    : "Video's own audio is muted for this preview"}
                </div>
              )}
            </div>

            {/* Script Text & Directing Notes */}
            <div className="flex-1 min-h-[160px] rounded-lg border border-border bg-background/80 p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-muted-foreground">Screenplay &amp; Directing Notes</span>
                <span className="text-[10px] text-muted-foreground font-mono">
                  {wordCount} words · {wps} w/s
                </span>
              </div>
              <div className="flex-1 min-h-0 text-xs leading-relaxed text-foreground/90 font-mono whitespace-pre-wrap bg-muted/30 p-2.5 rounded-lg border border-border/60 overflow-y-auto selection:bg-blue-600/40">
                {activeBeat.scriptText || activeBeat.directorNotes || (
                  <span className="italic text-muted-foreground">No script or directing notes.</span>
                )}
              </div>
            </div>

            {/* Audio Stem Mixer / Audio Status */}
            <div className="rounded-lg border border-border bg-background/80 p-3 space-y-2 shrink-0">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <SlidersHorizontal className="size-3.5 text-emerald-400" /> Audio Stems ({activeAudios.length})
                </span>
                {activeSolo && (
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => handleSolo(activeSolo)}
                    className="h-5 px-1.5 text-[10px] text-amber-400 hover:text-amber-300"
                  >
                    Clear Solo
                  </Button>
                )}
              </div>

              {activeVisual?.asset.mediaType === "video" && (
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-md border p-1.5 text-xs transition-colors",
                    videoAudioOn ? "border-blue-500/40 bg-blue-500/5" : "border-border/40 bg-muted/20 opacity-60",
                  )}
                >
                  <div className="flex-1 min-w-0">
                    <div className="truncate font-medium text-[11px] leading-tight flex items-center gap-1">
                      <Film className="size-3 text-blue-400 shrink-0" /> Video&apos;s own audio
                    </div>
                    <div className="text-[9px] text-muted-foreground">
                      {videoAudioOn
                        ? activeAudios.length > 0
                          ? "On — playing together with the stems"
                          : "On — playing the video's baked-in audio"
                        : "Muted (saved on this take) — only the stems are heard"}
                    </div>
                  </div>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => persistVideoAudioMuted(!videoAudioMuted)}
                    className={cn(
                      "size-6 cursor-pointer",
                      videoAudioOn ? "text-blue-400 hover:text-blue-300" : "text-muted-foreground hover:text-foreground",
                    )}
                    title={videoAudioOn ? "Mute the video's own audio" : "Unmute the video's own audio"}
                    aria-pressed={videoAudioMuted}
                  >
                    {videoAudioOn ? <Volume2 className="size-3" /> : <VolumeX className="size-3" />}
                  </Button>
                </div>
              )}

              {activeAudios.length > 0 ? (
                <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                  {activeAudios.map((stem) => {
                    const isMuted = stemMutes[stem.id] ?? false;
                    const isSolo = activeSolo === stem.id;
                    const vol = stemVolumes[stem.id] ?? 1.0;

                    return (
                      <div
                        key={stem.id}
                        className={cn(
                          "flex items-center gap-2 rounded-md border p-1.5 text-xs transition-colors",
                          isMuted ? "border-border/40 bg-muted/20 opacity-60" : "border-border bg-background/80",
                        )}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="truncate font-medium text-[11px] leading-tight">
                            {stem.label ?? stem.asset.name}
                          </div>
                          <div className="text-[9px] text-muted-foreground font-mono">
                            {((stem.volumeDb ?? 0) >= 0 ? `+${stem.volumeDb ?? 0}` : stem.volumeDb)}dB base
                          </div>
                        </div>

                        {/* Volume slider */}
                        <div className="w-16">
                          <Slider
                            value={[vol * 100]}
                            min={0}
                            max={100}
                            step={5}
                            onValueChange={([val]) =>
                              setStemVolumes((prev) => ({ ...prev, [stem.id]: val / 100 }))
                            }
                            disabled={isMuted}
                            className="w-full"
                          />
                        </div>

                        {/* Mute button */}
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => toggleStemMute(stem.id)}
                          className={cn(
                            "size-6 cursor-pointer",
                            isMuted ? "text-red-400 hover:text-red-300" : "text-muted-foreground hover:text-foreground",
                          )}
                          title={isMuted ? "Unmute stem" : "Mute stem"}
                        >
                          {isMuted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}
                        </Button>

                        {/* Solo button */}
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => handleSolo(stem.id)}
                          className={cn(
                            "h-5 px-1 text-[9px] font-bold cursor-pointer rounded",
                            isSolo
                              ? "bg-amber-500 text-black hover:bg-amber-400"
                              : "text-muted-foreground hover:text-foreground hover:bg-muted",
                          )}
                          title="Solo this stem"
                        >
                          S
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[11px] text-muted-foreground py-1 flex items-center gap-1.5">
                  <Volume2 className="size-3.5 text-muted-foreground/60" />
                  <span>
                    {activeVisual?.asset.mediaType === "video"
                      ? videoAudioOn
                        ? "Playing the video's own audio. No external stems attached."
                        : "Video's own audio is muted. No external stems attached."
                      : "No external stems attached."}
                  </span>
                </div>
              )}

              {/* Reference Audio Context Note */}
              {referenceAudios.length > 0 && (
                <div className="border-t border-border/40 pt-2 text-[10px] text-muted-foreground/70 flex items-center gap-1">
                  <Mic className="size-3 text-muted-foreground/50 shrink-0" />
                  <span className="truncate">
                    Conditioning Voice Ref: {referenceAudios[0].label ?? referenceAudios[0].asset.name}
                  </span>
                </div>
              )}
            </div>

            {/* Approval Action Bar */}
            <div className="flex items-center gap-2 pt-2 border-t border-border/60 shrink-0">
              <span className="text-[11px] text-muted-foreground font-medium">Status:</span>
              <Button
                size="xs"
                variant={activeBeat.status === "approved" ? "default" : "outline"}
                onClick={() => handleStatusChange("approved")}
                className={cn(
                  "flex-1 gap-1 text-xs cursor-pointer",
                  activeBeat.status === "approved" && "bg-emerald-600 hover:bg-emerald-500 text-white",
                )}
              >
                <Check className="size-3" /> Approved
              </Button>
              <Button
                size="xs"
                variant={activeBeat.status === "needs_retake" ? "default" : "outline"}
                onClick={() => handleStatusChange("needs_retake")}
                className={cn(
                  "flex-1 gap-1 text-xs cursor-pointer",
                  activeBeat.status === "needs_retake" && "bg-red-600 hover:bg-red-500 text-white",
                )}
              >
                <Flag className="size-3" /> Retake
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
