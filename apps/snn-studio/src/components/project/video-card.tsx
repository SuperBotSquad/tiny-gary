"use client";

import Link from "next/link";
import { toast } from "sonner";
import { Archive, ArchiveRestore, CircleCheck, Copy, Download, Globe, Loader2, MoreHorizontal, PencilRuler, Play, Skull, Trash2 } from "lucide-react";
import type { VideoCardDTO } from "@/lib/types";
import { del, errorMessage, patch, post } from "@/lib/api";
import { formatDuration, formatRelative } from "@/lib/format";
import { StatusPill } from "@/components/studio/status-pill";
import { HelpTip } from "@/components/studio/help-tip";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export function VideoCard({ video, onChanged }: { video: VideoCardDTO; onChanged: () => void }) {
  const latest = video.latestMaster ?? video.latestPreview ?? null;
  const playable = latest?.outputUrl ?? null;
  const poster = latest?.posterUrl ?? undefined;
  const downloadable = video.latestMaster?.outputUrl ?? video.latestPreview?.outputUrl ?? null;
  const aspectClass = video.aspectRatio === "9:16" ? "aspect-[9/16] max-h-72 mx-auto" : video.aspectRatio === "1:1" ? "aspect-square max-h-72 mx-auto" : "aspect-video";

  async function assemble(type: "preview_proxy" | "master_export") {
    try {
      await post(`/api/videos/${video.id}/assembly`, { type });
      toast.success(type === "preview_proxy" ? "Preview assembly queued" : "Master export queued");
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div className="relative bg-black">
        {playable ? (
          <video key={playable} src={playable} poster={poster} controls preload="metadata" className={`w-full object-contain ${aspectClass}`} />
        ) : video.fallbackPosterUrl ? (
          <div className={`relative w-full overflow-hidden bg-black ${aspectClass}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={video.fallbackPosterUrl} alt={video.title} className="h-full w-full object-contain" />
            <div className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-muted-foreground backdrop-blur">
              Starter image
            </div>
          </div>
        ) : (
          <div className={`flex w-full items-center justify-center text-xs text-muted-foreground ${aspectClass}`}>
            {video.activeJob ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" /> {video.activeJob.status} {video.activeJob.progress ? `${Math.round(video.activeJob.progress)}%` : ""}
              </span>
            ) : (
              <span className="inline-flex items-center gap-2">
                <Play className="size-4" /> No preview assembled yet
              </span>
            )}
          </div>
        )}
        {video.activeJob && playable && (
          <div className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-background/80 px-2 py-0.5 text-[10px]">
            <Loader2 className="size-3 animate-spin" /> {video.activeJob.type === "master_export" ? "Exporting" : "Rendering"} {Math.round(video.activeJob.progress)}%
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <Link href={`/videos/${video.id}`} className="min-w-0 truncate font-medium hover:underline" title={video.title}>
            {video.title}
          </Link>
          <StatusPill status={video.status} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          <Badge variant="outline">{video.aspectRatio}</Badge>
          <Badge variant="outline">{video.targetDuration ? formatDuration(video.targetDuration) : `${video.fps} fps`}</Badge>
          <span>{video.beatCount} beat{video.beatCount === 1 ? "" : "s"}</span>
          <span className="ml-auto">{formatRelative(video.updatedAt)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button asChild size="sm">
            <Link href={`/videos/${video.id}`}>
              <PencilRuler /> Open Editor
            </Link>
          </Button>
          <HelpTip tip="Render a fast 720p draft of the current timeline">
            <Button size="sm" variant="outline" onClick={() => assemble("preview_proxy")} disabled={Boolean(video.activeJob)}>
              <Play /> Assemble Preview
            </Button>
          </HelpTip>
          {downloadable ? (
            <HelpTip tip={video.latestMaster ? "Download the latest 1080p master" : "Download the latest preview draft"}>
              <Button asChild size="sm" variant="outline">
                <a href={`${downloadable}?download=1`}>
                  <Download /> MP4
                </a>
              </Button>
            </HelpTip>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon-sm" variant="ghost" className="ml-auto" aria-label="More">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => assemble("master_export")}>
                <Download /> Export 1080p master
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={async () => {
                  try {
                    await post(`/api/videos/${video.id}/clone`, {});
                    toast.success("Video duplicated");
                    onChanged();
                  } catch (err) {
                    toast.error(errorMessage(err));
                  }
                }}
              >
                <Copy /> Duplicate video
              </DropdownMenuItem>
              {video.status === "done" ? (
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      await patch(`/api/videos/${video.id}`, { status: "draft" });
                      toast.success("Video moved back to draft");
                      onChanged();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                >
                  <ArchiveRestore /> Move back to active
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      await patch(`/api/videos/${video.id}`, { status: "done" });
                      toast.success("Video marked as done");
                      onChanged();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                >
                  <CircleCheck /> Mark as done
                </DropdownMenuItem>
              )}
              {video.status === "published" ? (
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      await patch(`/api/videos/${video.id}`, { status: "draft" });
                      toast.success("Video moved back to draft");
                      onChanged();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                >
                  <ArchiveRestore /> Move back to active
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      await patch(`/api/videos/${video.id}`, { status: "published" });
                      toast.success("Video marked as published");
                      onChanged();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                >
                  <Globe /> Mark as published
                </DropdownMenuItem>
              )}
              {video.status === "archived" || video.status === "dead" ? (
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      await patch(`/api/videos/${video.id}`, { status: "draft" });
                      toast.success("Video restored to draft");
                      onChanged();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                >
                  <ArchiveRestore /> {video.status === "dead" ? "Revive video" : "Unarchive video"}
                </DropdownMenuItem>
              ) : null}
              {video.status === "archived" ? (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={async () => {
                    try {
                      await patch(`/api/videos/${video.id}`, { status: "dead" });
                      toast.success("Video marked as dead");
                      onChanged();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                >
                  <Skull /> Mark as Dead
                </DropdownMenuItem>
              ) : video.status === "dead" ? (
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      await patch(`/api/videos/${video.id}`, { status: "archived" });
                      toast.success("Video archived");
                      onChanged();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                >
                  <Archive /> Move to Archived
                </DropdownMenuItem>
              ) : (
                <>
                  <DropdownMenuItem
                    onClick={async () => {
                      try {
                        await patch(`/api/videos/${video.id}`, { status: "archived" });
                        toast.success("Video archived");
                        onChanged();
                      } catch (err) {
                        toast.error(errorMessage(err));
                      }
                    }}
                  >
                    <Archive /> Archive video
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={async () => {
                      try {
                        await patch(`/api/videos/${video.id}`, { status: "dead" });
                        toast.success("Video marked as dead");
                        onChanged();
                      } catch (err) {
                        toast.error(errorMessage(err));
                      }
                    }}
                  >
                    <Skull /> Mark as Dead
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuItem
                variant="destructive"
                onClick={async () => {
                  if (!confirm(`Delete "${video.title}"? Beats, takes and timeline will be removed (assets stay in the library).`)) return;
                  try {
                    await del(`/api/videos/${video.id}`);
                    toast.success("Video deleted");
                    onChanged();
                  } catch (err) {
                    toast.error(errorMessage(err));
                  }
                }}
              >
                <Trash2 /> Delete video
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
}
