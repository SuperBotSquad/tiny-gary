"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Activity, ArrowLeft, Film, Images, MessageSquare, Plus, Trash2 } from "lucide-react";
import type { ProjectFullDTO } from "@/lib/types";
import { del, errorMessage, patch, post } from "@/lib/api";
import { StatusPill } from "@/components/studio/status-pill";
import { EmptyState } from "@/components/studio/empty-state";
import { VideoCard } from "@/components/project/video-card";
import { ActivityFeed } from "@/components/project/activity-feed";
import { CommentThread, useOpenCommentCount } from "@/components/studio/comment-thread";
import { MediaPool } from "@/components/media/media-pool";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type VideoFilter = "active" | "done" | "published" | "archived" | "dead" | "all";

/** Video tabs on the project page. Archived (shelved, may return) and Dead (abandoned) are separate buckets. */
const VIDEO_FILTERS: { key: VideoFilter; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "done", label: "Done" },
  { key: "published", label: "Published" },
  { key: "archived", label: "Archived" },
  { key: "dead", label: "Dead" },
  { key: "all", label: "All" },
];

export function ProjectHub({ id }: { id: string }) {
  const { data: project, mutate, error } = useSWR<ProjectFullDTO>(`/api/projects/${id}`, {
    refreshInterval: (data) => {
      const isJobRunning = data?.videos?.some((v) => Boolean(v.activeJob));
      return isJobRunning ? 3000 : 0;
    },
  });
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [aspect, setAspect] = useState("16:9");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [videoFilter, setVideoFilter] = useState<VideoFilter>("active");
  const router = useRouter();
  const openComments = useOpenCommentCount(`/api/projects/${id}/comments`);

  if (error && !project) return <EmptyState title="Project not found" description={errorMessage(error)} action={<Button asChild><Link href="/">Back to projects</Link></Button>} />;
  if (!project) return <div className="text-sm text-muted-foreground">Loading project…</div>;

  async function createVideo() {
    if (!title.trim() || !project) return;
    setBusy(true);
    try {
      await post(`/api/projects/${project.id}/videos`, {
        title: title.trim(),
        aspectRatio: aspect,
        targetDuration: target ? Number(target) : undefined,
      });
      toast.success("Video created");
      setOpen(false);
      setTitle("");
      void mutate();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <Button asChild variant="ghost" size="icon-sm" className="mt-0.5">
          <Link href="/" aria-label="Back to projects">
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{project.title}</h1>
            <Select value={project.status} onValueChange={async (v) => {
              try {
                await patch(`/api/projects/${project.id}`, { status: v });
                void mutate();
              } catch (err) {
                toast.error(errorMessage(err));
              }
            }}>
              <SelectTrigger size="sm" className="h-6 w-auto gap-1 border-0 bg-transparent px-0 shadow-none">
                <StatusPill status={project.status} />
              </SelectTrigger>
              <SelectContent position="popper">
                {["active", "done", "archived", "dead"].map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {project.tags.map((t) => (
              <Badge key={t} variant="secondary" className="font-normal">
                {t}
              </Badge>
            ))}
            {project.status === "dead" && (
              <Button
                size="xs"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={async () => {
                  if (!confirm(`Permanently delete "${project.title}"? Its ${project.videos.length} video(s), beats, takes and ${project.assetCount} asset(s) are removed, including media files no other project uses. This cannot be undone.`)) return;
                  try {
                    await del(`/api/projects/${project.id}`);
                    toast.success("Project deleted");
                    router.push("/");
                  } catch (err) {
                    toast.error(errorMessage(err));
                  }
                }}
              >
                <Trash2 /> Delete permanently
              </Button>
            )}
          </div>
          {project.description && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{project.description}</p>}
          <p className="mt-1 text-xs text-muted-foreground">
            {project.videos.length} video{project.videos.length === 1 ? "" : "s"} · {project.assetCount} asset{project.assetCount === 1 ? "" : "s"} · id {project.id}
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus /> New Video
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New video deliverable</DialogTitle>
              <DialogDescription>Creates the video with four default tracks (V1 Main Video, V2 Overlays, A1 Dialogue, A2 Music).</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="v-title">Title</Label>
                <Input id="v-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Acme - Springfield, OK" autoFocus />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Aspect ratio</Label>
                  <Select value={aspect} onValueChange={setAspect}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="16:9">16:9 landscape</SelectItem>
                      <SelectItem value="9:16">9:16 vertical</SelectItem>
                      <SelectItem value="1:1">1:1 square</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="v-target">Target duration (s)</Label>
                  <Input id="v-target" type="number" min={1} value={target} onChange={(e) => setTarget(e.target.value)} placeholder="30" />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={createVideo} disabled={busy || !title.trim()}>
                {busy ? "Creating…" : "Create video"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <Tabs defaultValue="videos">
        <TabsList>
          <TabsTrigger value="videos">
            <Film /> Videos
          </TabsTrigger>
          <TabsTrigger value="media">
            <Images /> Media Pool
          </TabsTrigger>
          <TabsTrigger value="comments">
            <MessageSquare /> Comments
            {openComments > 0 && (
              <span className="rounded-full bg-rose-500/20 px-1.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">{openComments}</span>
            )}
          </TabsTrigger>
          <TabsTrigger value="activity">
            <Activity /> Activity
          </TabsTrigger>
        </TabsList>
        <TabsContent value="videos" className="pt-4">
          {project.videos.length === 0 ? (
            <EmptyState
              icon={Film}
              title="No video deliverables yet"
              description="Add a video to start writing beats, staging takes and assembling cuts."
              action={
                <Button onClick={() => setOpen(true)}>
                  <Plus /> New Video
                </Button>
              }
            />
          ) : (
            (() => {
              const INACTIVE = ["done", "published", "archived", "dead"];
              const buckets = {
                active: project.videos.filter((v) => !INACTIVE.includes(v.status)),
                done: project.videos.filter((v) => v.status === "done"),
                published: project.videos.filter((v) => v.status === "published"),
                archived: project.videos.filter((v) => v.status === "archived"),
                dead: project.videos.filter((v) => v.status === "dead"),
                all: project.videos,
              };
              const visibleVideos = buckets[videoFilter];

              return (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-lg bg-muted p-0.5 text-xs">
                      {VIDEO_FILTERS.map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setVideoFilter(f.key)}
                          className={cn(
                            "rounded-md px-2.5 py-1 transition-colors",
                            videoFilter === f.key ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {f.label} ({buckets[f.key].length})
                        </button>
                      ))}
                    </div>
                  </div>

                  {visibleVideos.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                      No videos match the &quot;{videoFilter}&quot; filter.
                    </div>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {visibleVideos.map((v) => (
                        <VideoCard key={v.id} video={v} onChanged={() => void mutate()} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </TabsContent>
        <TabsContent value="media" className="pt-4">
          <MediaPool projectId={project.id} />
        </TabsContent>
        <TabsContent value="comments" className="max-w-3xl pt-4">
          <CommentThread endpoint={`/api/projects/${id}/comments`} scope="project" />
        </TabsContent>
        <TabsContent value="activity" className="pt-4">
          <ActivityFeed projectId={project.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
