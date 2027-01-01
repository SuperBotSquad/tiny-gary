"use client";

import useSWR from "swr";
import { Bot, CheckCircle2, Clapperboard, Flag, MessageSquare, PackageCheck, Upload, User, XCircle } from "lucide-react";
import type { EventDTO } from "@/lib/types";
import { formatRelative } from "@/lib/format";
import { EmptyState } from "@/components/studio/empty-state";
import { Badge } from "@/components/ui/badge";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  retake_requested: Flag,
  beat_approved: CheckCircle2,
  take_staged: Clapperboard,
  assembly_ready: PackageCheck,
  assembly_failed: XCircle,
  comment_added: MessageSquare,
  asset_ingested: Upload,
  video_created: Clapperboard,
  video_status_changed: Clapperboard,
};

export function ActivityFeed({ projectId, limit = 100 }: { projectId: string; limit?: number }) {
  const { data: events } = useSWR<EventDTO[]>(`/api/projects/${projectId}/events?limit=${limit}`, { refreshInterval: 4000 });
  if (!events) return <div className="text-sm text-muted-foreground">Loading activity…</div>;
  if (events.length === 0) {
    return <EmptyState title="No activity yet" description="Approvals, retake flags, staged takes and finished assemblies show up here — and are pushed to subscribed agent webhooks." />;
  }
  return (
    <ol className="space-y-1.5">
      {events.map((e) => {
        const Icon = ICONS[e.eventType] ?? Clapperboard;
        const tone = e.eventType === "retake_requested" || e.eventType === "assembly_failed" ? "text-red-400" : e.eventType === "beat_approved" || e.eventType === "assembly_ready" ? "text-emerald-400" : "text-muted-foreground";
        return (
          <li key={e.id} className="flex items-start gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm">
            <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate">{e.message}</span>
                <Badge variant="outline" className="font-mono text-[10px] font-normal">
                  {e.eventType}
                </Badge>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                {e.authorType === "agent" ? <Bot className="size-3" /> : <User className="size-3" />}
                <span>{e.authorName}</span>
                <span>·</span>
                <span>{formatRelative(e.createdAt)}</span>
                {e.videoId && (
                  <a className="ml-auto hover:underline" href={`/videos/${e.videoId}`}>
                    open video →
                  </a>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
