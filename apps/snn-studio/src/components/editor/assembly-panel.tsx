"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Download, Link2, Loader2, Play, Sparkles, Trash2 } from "lucide-react";
import type { AssemblyDTO, VideoFullDTO } from "@/lib/types";
import { del, errorMessage, post } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/components/studio/status-pill";
import { HelpTip } from "@/components/studio/help-tip";
import { AssetPicker } from "@/components/media/asset-picker";
import { Button } from "@/components/ui/button";

export function AssemblyPanel({ video, onChanged }: { video: VideoFullDTO; onChanged: () => void }) {
  const { data: jobs, mutate } = useSWR<AssemblyDTO[]>(`/api/videos/${video.id}/assemblies`, {
    refreshInterval: (latest) => (latest?.some((j) => j.status === "queued" || j.status === "processing") ? 1500 : 8000),
  });
  const active = jobs?.find((j) => j.status === "queued" || j.status === "processing") ?? null;
  const hasClips = video.timelineTracks.some((t) => t.clips.length > 0);
  const [attachAs, setAttachAs] = useState<"preview_proxy" | "master_export" | null>(null);

  /** Attach a cut made outside the assembly engine (same call agents make: POST /api/videos/:id/assemblies). */
  async function attach(assetId: string, type: "preview_proxy" | "master_export") {
    try {
      await post(`/api/videos/${video.id}/assemblies`, { assetId, type });
      toast.success(type === "master_export" ? "Attached as master" : "Attached as preview");
      void mutate();
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function remove(job: AssemblyDTO) {
    const what = job.qa?.external ? "Detach this render? The asset stays in the library." : "Delete this render and its file?";
    if (!confirm(what)) return;
    try {
      await del(`/api/assembly/${job.id}`);
      toast.success("Render removed");
      void mutate();
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function trigger(type: "preview_proxy" | "master_export") {
    try {
      await post(`/api/videos/${video.id}/assembly`, { type });
      toast.success(type === "preview_proxy" ? "Preview assembly queued" : "Master export queued");
      void mutate();
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-card">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-xs">
        <span className="font-medium">Assembly</span>
        <div className="ml-auto flex gap-1">
          <HelpTip tip="Fast 720p draft of the timeline for review (same call agents make with type preview_proxy)">
            <Button size="xs" variant="outline" disabled={!hasClips || Boolean(active)} onClick={() => trigger("preview_proxy")}>
              <Play /> Preview
            </Button>
          </HelpTip>
          <HelpTip tip="Full 1080p master with loudness normalization and export QA">
            <Button size="xs" disabled={!hasClips || Boolean(active)} onClick={() => trigger("master_export")}>
              <Sparkles /> Master
            </Button>
          </HelpTip>
          <HelpTip tip="Attach a finished cut from the library as this video's preview (a cut made outside the assembly engine)">
            <Button size="xs" variant="ghost" onClick={() => setAttachAs("preview_proxy")}>
              <Link2 /> Attach preview
            </Button>
          </HelpTip>
          <HelpTip tip="Attach a finished cut from the library as this video's master">
            <Button size="xs" variant="ghost" onClick={() => setAttachAs("master_export")}>
              <Link2 /> Attach master
            </Button>
          </HelpTip>
        </div>
      </div>
      <div className="studio-scroll flex-1 space-y-1.5 overflow-y-auto p-2">
        {!jobs ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : jobs.length === 0 ? (
          <p className="p-2 text-xs text-muted-foreground">
            {hasClips ? "No renders yet. Assemble a preview to scrub a real draft, or export a master when approved." : "Place clips on the timeline (or lay out beats) to enable assembly."}
          </p>
        ) : (
          jobs.map((j) => (
            <div key={j.id} className="rounded-lg border border-border p-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-medium">
                  {j.qa?.external ? (j.type === "master_export" ? "Master (attached)" : "Preview (attached)") : j.type === "master_export" ? "Master 1080p" : "Preview 720p"}
                </span>
                <StatusPill status={j.status} />
                <span className="ml-auto text-muted-foreground">{formatRelative(j.createdAt)}</span>
                {j.status !== "queued" && j.status !== "processing" && (
                  <HelpTip tip={j.qa?.external ? "Detach this render (the asset stays in the library)" : "Delete this render and its file"}>
                    <Button size="icon-xs" variant="ghost" aria-label="Remove render" onClick={() => void remove(j)}>
                      <Trash2 />
                    </Button>
                  </HelpTip>
                )}
              </div>
              {(j.status === "processing" || j.status === "queued") && (
                <div className="mt-1.5 flex items-center gap-2">
                  <Loader2 className="size-3 animate-spin" />
                  <div className="h-1.5 flex-1 overflow-hidden rounded bg-muted">
                    <div className="h-full bg-[var(--studio-accent)] transition-all" style={{ width: `${Math.max(2, j.progress)}%` }} />
                  </div>
                  <span className="w-9 text-right tabular-nums">{Math.round(j.progress)}%</span>
                </div>
              )}
              {j.status === "failed" && <p className="mt-1 whitespace-pre-wrap text-red-300">{j.errorMsg}</p>}
              {j.status === "completed" && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {j.qa && (
                    <>
                      <QaChip ok={j.qa.syncOk} label={j.qa.syncDeltaFrames != null ? `sync Δ ${j.qa.syncDeltaFrames}f` : "sync n/a"} />
                      {j.qa.integratedLoudness != null && <QaChip ok={j.qa.loudnessOk} label={`${j.qa.integratedLoudness.toFixed(1)} LUFS`} />}
                      <span className="text-muted-foreground">
                        {j.qa.width}×{j.qa.height} · {j.qa.videoDuration?.toFixed(2)}s
                      </span>
                    </>
                  )}
                  {j.outputUrl && (
                    <Button asChild size="xs" variant="outline" className="ml-auto">
                      <a href={`${j.outputUrl}?download=1`}>
                        <Download /> MP4
                      </a>
                    </Button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
      <AssetPicker
        open={attachAs !== null}
        onOpenChange={(o) => !o && setAttachAs(null)}
        projectId={video.projectId}
        mediaTypes={["video"]}
        title={attachAs === "master_export" ? "Attach a master" : "Attach a preview"}
        description="Pick the finished cut from this project's media. It is attached to the video as a render; the asset itself is not changed."
        pickLabel="Attach"
        onPick={(a) => {
          if (attachAs) void attach(a.id, attachAs);
        }}
      />
    </div>
  );
}

function QaChip({ ok, label }: { ok: boolean | null; label: string }) {
  return (
    <span className={cn("rounded-full border px-1.5 py-px text-[10px]", ok === false ? "border-red-500/40 text-red-300" : ok ? "border-emerald-500/40 text-emerald-300" : "border-border text-muted-foreground")}>
      {label}
    </span>
  );
}
