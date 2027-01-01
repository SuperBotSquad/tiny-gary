"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Plus, Trash2, Webhook } from "lucide-react";
import { useTags } from "@/hooks/use-tags";
import { useMe } from "@/hooks/use-me";
import { del, errorMessage, patch, post } from "@/lib/api";
import type { TagDTO } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const CATEGORIES: Array<{ key: TagDTO["category"]; title: string; description: string }> = [
  { key: "asset_tag", title: "Asset Tags", description: "Labels for media in the pool: starter, end_card, b-roll, logo, cta_audio…" },
  { key: "status_tag", title: "Status Tags", description: "Workflow statuses and the colors their pills use across the studio." },
  { key: "project_tag", title: "Project Tags", description: "Suggested tags for projects." },
];

interface WebhookRow {
  id: string;
  url: string;
  agentId: string;
  events: string[];
  active: boolean;
  createdAt: string;
}

export function TagsManager() {
  const { tags, mutate } = useTags();
  const { me } = useMe();
  const { data: hooks, mutate: mutateHooks } = useSWR<WebhookRow[]>("/api/webhooks/subscribe");
  const [drafts, setDrafts] = useState<Record<string, { name: string; color: string }>>({});
  const [origin, setOrigin] = useState("");
  const [hookUrl, setHookUrl] = useState("");

  /** Same call agents make: POST /api/webhooks/subscribe. */
  async function addHook() {
    if (!hookUrl.trim()) return;
    try {
      await post("/api/webhooks/subscribe", { url: hookUrl.trim() });
      setHookUrl("");
      void mutateHooks();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  useEffect(() => setOrigin(window.location.origin), []);

  async function add(category: TagDTO["category"]) {
    const d = drafts[category];
    if (!d?.name.trim()) return;
    try {
      await post("/api/admin/tags", { category, name: d.name.trim(), color: d.color || undefined });
      setDrafts((x) => ({ ...x, [category]: { name: "", color: d.color } }));
      void mutate();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {CATEGORIES.map((c) => {
        const list = tags.filter((t) => t.category === c.key);
        const draft = drafts[c.key] ?? { name: "", color: "#64748b" };
        return (
          <Card key={c.key}>
            <CardHeader>
              <CardTitle>{c.title}</CardTitle>
              <CardDescription>{c.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <ul className="space-y-1.5">
                {list.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="color"
                      value={t.color ?? "#64748b"}
                      onChange={async (e) => {
                        try {
                          await patch(`/api/admin/tags/${t.id}`, { color: e.target.value });
                          void mutate();
                        } catch (err) {
                          toast.error(errorMessage(err));
                        }
                      }}
                      className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
                      aria-label={`Color for ${t.name}`}
                    />
                    <span className="rounded-md border px-2 py-0.5 text-xs" style={{ borderColor: `${t.color ?? "#64748b"}66`, color: t.color ?? undefined }}>
                      {t.name}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="ml-auto text-muted-foreground"
                      aria-label={`Delete ${t.name}`}
                      onClick={async () => {
                        if (!confirm(`Delete tag "${t.name}"?`)) return;
                        try {
                          await del(`/api/admin/tags/${t.id}`);
                          void mutate();
                        } catch (err) {
                          toast.error(errorMessage(err));
                        }
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
                {list.length === 0 && <li className="text-xs text-muted-foreground">No tags.</li>}
              </ul>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={draft.color}
                  onChange={(e) => setDrafts((x) => ({ ...x, [c.key]: { ...draft, color: e.target.value } }))}
                  className="size-8 cursor-pointer rounded border-0 bg-transparent p-0"
                  aria-label="New tag color"
                />
                <Input
                  value={draft.name}
                  placeholder="new tag name"
                  onChange={(e) => setDrafts((x) => ({ ...x, [c.key]: { ...draft, name: e.target.value } }))}
                  onKeyDown={(e) => e.key === "Enter" && add(c.key)}
                />
                <Button variant="outline" onClick={() => add(c.key)} disabled={!draft.name.trim()}>
                  <Plus /> Add
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Webhook className="size-4" /> Agent webhooks
          </CardTitle>
          <CardDescription>Agents register with POST /api/webhooks/subscribe to receive events (retake_requested, beat_approved, assembly_ready…).</CardDescription>
        </CardHeader>
        <CardContent>
          {!hooks?.length ? (
            <p className="text-xs text-muted-foreground">No subscriptions yet. Agents can also poll GET /api/projects/:id/events.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {hooks.map((h) => (
                <li key={h.id} className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-xs">{h.url}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {h.agentId} · {h.events.length ? h.events.join(", ") : "all events"}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Remove webhook"
                    onClick={async () => {
                      try {
                        await del(`/api/webhooks/${h.id}`);
                        void mutateHooks();
                      } catch (err) {
                        toast.error(errorMessage(err));
                      }
                    }}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex items-center gap-2">
            <Input
              value={hookUrl}
              placeholder="https://agent.example/hooks/snn (receives all events)"
              onChange={(e) => setHookUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void addHook()}
            />
            <Button variant="outline" onClick={() => void addHook()} disabled={!hookUrl.trim()}>
              <Plus /> Add
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Agent access</CardTitle>
          <CardDescription>The Parity Law: everything in this UI is a call to the same REST API agents use.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            Discovery: <a className="underline" href="/api/openapi.json" target="_blank" rel="noreferrer">/api/openapi.json</a> · Interactive docs:{" "}
            <a className="underline" href="/api/docs" target="_blank" rel="noreferrer">/api/docs</a>
          </p>
          <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs">
{`curl -H "X-Agent-Key: $SNN_AGENT_KEY" -H "X-Agent-Id: tiny-gary" \\
  ${origin}/api/projects`}
          </pre>
          <p className="text-xs text-muted-foreground">
            On a local Studio the key is optional: a call that sends <code>X-Agent-Id</code> is recorded under that agent. A hosted Studio requires a key from <code>AGENT_API_KEYS</code>. You are signed in as {me?.name ?? "…"} ({me?.type ?? "…"}).
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
