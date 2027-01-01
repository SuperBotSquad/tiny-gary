"use client";

import useSWR from "swr";
import type { TagDTO } from "@/lib/types";

const FALLBACK_STATUS: Record<string, string> = {
  draft: "#71717a",
  prepped: "#0ea5e9",
  in_progress: "#3b82f6",
  review: "#f59e0b",
  needs_review: "#f59e0b",
  needs_retake: "#ef4444",
  approved: "#22c55e",
  rendered: "#14b8a6",
  completed: "#22c55e",
  done: "#16a34a",
  published: "#8b5cf6",
  processing: "#3b82f6",
  queued: "#71717a",
  failed: "#ef4444",
  active: "#22c55e",
  archived: "#71717a",
  dead: "#dc2626",
};

export function useTags() {
  const { data, mutate } = useSWR<TagDTO[]>("/api/admin/tags");
  const tags = data ?? [];
  const colorFor = (name: string, category: "asset_tag" | "status_tag" | "project_tag") => {
    const t = tags.find((x) => x.category === category && x.name === name);
    if (t?.color) return t.color;
    if (category === "status_tag") return FALLBACK_STATUS[name] ?? "#71717a";
    return "#64748b";
  };
  return {
    tags,
    assetTags: tags.filter((t) => t.category === "asset_tag"),
    statusTags: tags.filter((t) => t.category === "status_tag"),
    projectTags: tags.filter((t) => t.category === "project_tag"),
    colorFor,
    mutate,
  };
}
