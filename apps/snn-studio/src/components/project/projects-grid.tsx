"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { toast } from "sonner";
import { Clapperboard, Film, Images, Plus } from "lucide-react";
import type { ProjectDTO } from "@/lib/types";
import { errorMessage, post } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/components/studio/status-pill";
import { EmptyState } from "@/components/studio/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function ProjectsGrid() {
  const { data: projects, mutate, isLoading } = useSWR<ProjectDTO[]>("/api/projects");
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"active" | "done" | "archived" | "dead" | "all">("active");

  const filteredProjects = projects?.filter((p) => {
    if (statusFilter === "all") return true;
    if (statusFilter === "active") return p.status === "active" || !p.status;
    if (statusFilter === "done") return p.status === "done" || p.status === "completed";
    return p.status === statusFilter;
  });

  async function create() {
    if (!title.trim()) return;
    setBusy(true);
    try {
      await post("/api/projects", {
        title: title.trim(),
        description: description.trim() || undefined,
        tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      });
      toast.success("Project created");
      setOpen(false);
      setTitle("");
      setDescription("");
      setTags("");
      void mutate();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Projects</h1>
          <p className="text-sm text-muted-foreground">Each project holds one or many video deliverables plus its own media pool.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus /> New Project
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New project</DialogTitle>
              <DialogDescription>Agents can do the same with POST /api/projects.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="p-title">Title</Label>
                <Input id="p-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Acme Dealer Video Ads" autoFocus />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-desc">Description</Label>
                <Textarea id="p-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-tags">Tags (comma separated)</Label>
                <Input id="p-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="acme, meta_ads, q4" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={create} disabled={busy || !title.trim()}>
                {busy ? "Creating…" : "Create project"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex items-center gap-1 border-b border-border pb-2 text-xs">
        {(["active", "done", "archived", "dead", "all"] as const).map((s) => {
          const count = projects?.filter((p) => {
            if (s === "all") return true;
            if (s === "active") return p.status === "active" || !p.status;
            if (s === "done") return p.status === "done" || p.status === "completed";
            return p.status === s;
          }).length ?? 0;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={cn(
                "rounded-md px-2.5 py-1 capitalize transition-colors",
                statusFilter === s ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {s} <span className="ml-0.5 text-[10px] opacity-70">({count})</span>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground">Loading projects…</div>
      ) : !filteredProjects?.length ? (
        <EmptyState
          icon={Clapperboard}
          title={statusFilter === "all" ? "No projects yet" : `No ${statusFilter} projects`}
          description={statusFilter === "all" ? "Create your first project to start staging beats, takes and timelines." : `Switch tabs or change a project's status to see it here.`}
          action={
            statusFilter === "all" ? (
              <Button onClick={() => setOpen(true)}>
                <Plus /> New Project
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredProjects.map((p) => (
            <Link
              key={p.id}
              href={`/projects/${p.id}`}
              className="group flex flex-col gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/30"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium group-hover:underline">{p.title}</div>
                  <div className="text-xs text-muted-foreground">/{p.slug}</div>
                </div>
                <StatusPill status={p.status} />
              </div>
              {p.description && <p className="line-clamp-2 text-xs text-muted-foreground">{p.description}</p>}
              <div className="mt-auto flex items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Film className="size-3.5" /> {p.videoCount} video{p.videoCount === 1 ? "" : "s"}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Images className="size-3.5" /> {p.assetCount} asset{p.assetCount === 1 ? "" : "s"}
                </span>
                <span className="ml-auto">{formatRelative(p.updatedAt)}</span>
              </div>
              {p.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {p.tags.map((t) => (
                    <Badge key={t} variant="secondary" className="font-normal">
                      {t}
                    </Badge>
                  ))}
                </div>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
