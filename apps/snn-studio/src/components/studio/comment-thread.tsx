"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Edit2, MessageSquare, Trash2 } from "lucide-react";
import type { CommentDTO } from "@/lib/types";
import { del, errorMessage, patch, post } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type Filter = "all" | "open" | "resolved";

/** How many comments at this endpoint are still open. Shares the SWR cache with the thread itself. */
export function useOpenCommentCount(endpoint: string): number {
  const { data } = useSWR<CommentDTO[]>(endpoint);
  return data ? data.filter((c) => !c.resolved).length : 0;
}

/**
 * Comments on a whole project or a whole video. `endpoint` is the list/create route
 * (`/api/projects/{id}/comments` or `/api/videos/{id}/comments`); edits, resolve and delete
 * go through `/api/comments/{id}`, the same routes beat comments and agents use.
 */
export function CommentThread({ endpoint, scope }: { endpoint: string; scope: "project" | "video" }) {
  const { data: comments, mutate, error } = useSWR<CommentDTO[]>(endpoint);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  const open = useMemo(() => (comments ?? []).filter((c) => !c.resolved).length, [comments]);
  const shown = useMemo(() => {
    let list = [...(comments ?? [])];
    if (filter === "open") list = list.filter((c) => !c.resolved);
    if (filter === "resolved") list = list.filter((c) => c.resolved);
    // Open comments first; within each group, newest first.
    return list.sort((a, b) => {
      if (a.resolved !== b.resolved) return a.resolved ? 1 : -1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [comments, filter]);

  async function run(action: () => Promise<unknown>, done?: string) {
    try {
      await action();
      if (done) toast.success(done);
      await mutate();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function add() {
    const content = text.trim();
    if (!content) return;
    setBusy(true);
    await run(async () => {
      await post(endpoint, { content });
      setText("");
    });
    setBusy(false);
  }

  if (error && !comments) return <p className="text-sm text-destructive">{errorMessage(error)}</p>;

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 font-semibold">
            <MessageSquare className="size-4 text-muted-foreground" /> {scope === "project" ? "Project comments" : "Video comments"}
          </span>
          {open > 0 ? (
            <span className="rounded-full bg-rose-500/20 px-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-300">{open} open</span>
          ) : (comments?.length ?? 0) > 0 ? (
            <span className="rounded-full bg-emerald-500/20 px-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">All resolved ✓</span>
          ) : null}
        </div>
        {(comments?.length ?? 0) > 0 && (
          <div className="flex items-center rounded-lg bg-muted p-0.5 text-xs">
            {(["all", "open", "resolved"] as Filter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  "cursor-pointer rounded-md px-2 py-0.5 capitalize transition-colors",
                  filter === f ? "bg-background font-semibold text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Add a comment on this ${scope}… (Ctrl+Enter to post)`}
          className="min-h-16 text-sm"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void add();
            }
          }}
        />
        <div className="flex justify-end">
          <Button size="sm" disabled={busy || !text.trim()} onClick={() => void add()}>
            Post comment
          </Button>
        </div>
      </div>

      {!comments ? (
        <p className="py-2 text-center text-muted-foreground">Loading comments…</p>
      ) : comments.length === 0 ? (
        <p className="py-2 text-center italic text-muted-foreground">No comments on this {scope} yet.</p>
      ) : shown.length === 0 ? (
        <p className="py-2 text-center italic text-muted-foreground">No {filter} comments.</p>
      ) : (
        <div className="studio-scroll max-h-[50vh] space-y-2 overflow-y-auto pr-1.5">
          {shown.map((c) => (
            <div
              key={c.id}
              className={cn(
                "rounded-md border p-2.5 transition-all",
                c.resolved ? "border-border/50 bg-muted/20 opacity-60" : "border-border border-l-4 border-l-amber-500 bg-card shadow-xs dark:border-l-amber-400",
              )}
            >
              <div className="mb-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="font-semibold text-foreground">{c.authorName || "Operator"}</span>
                  <span className="text-[11px] text-muted-foreground">&bull; {c.authorType || "editor"}</span>
                  <span
                    className={cn(
                      "rounded px-1 text-[10px]",
                      c.resolved ? "bg-emerald-500/20 font-medium text-emerald-600 dark:text-emerald-400" : "bg-amber-500/20 font-bold text-amber-700 dark:text-amber-300",
                    )}
                  >
                    {c.resolved ? "resolved" : "open"}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground/60">
                    {new Date(c.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className={cn(
                      "cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors",
                      c.resolved
                        ? "text-muted-foreground hover:bg-muted hover:text-foreground"
                        : "border border-emerald-400/30 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300",
                    )}
                    onClick={() => void run(() => patch(`/api/comments/${c.id}`, { resolved: !c.resolved }))}
                  >
                    {c.resolved ? "Reopen" : "✓ Resolve"}
                  </button>
                  {editingId !== c.id && (
                    <button
                      type="button"
                      title="Edit comment"
                      className="cursor-pointer rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      onClick={() => {
                        setEditingId(c.id);
                        setEditingText(c.content);
                      }}
                    >
                      <Edit2 className="size-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    title="Delete comment"
                    className="cursor-pointer rounded p-1 text-muted-foreground transition-colors hover:bg-rose-500/15 hover:text-rose-500"
                    onClick={() => {
                      if (confirm("Are you sure you want to delete this comment?")) void run(() => del(`/api/comments/${c.id}`), "Comment deleted");
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
              {editingId === c.id ? (
                <div className="space-y-1.5">
                  <Textarea value={editingText} onChange={(e) => setEditingText(e.target.value)} className="min-h-16 text-sm" autoFocus />
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      disabled={!editingText.trim()}
                      onClick={() =>
                        void run(async () => {
                          await patch(`/api/comments/${c.id}`, { content: editingText.trim() });
                          setEditingId(null);
                        })
                      }
                    >
                      Save
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="whitespace-pre-wrap break-words text-foreground/90">{c.content}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
