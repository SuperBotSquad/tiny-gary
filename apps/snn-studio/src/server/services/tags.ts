import { prisma } from "@/server/db";
import type { z } from "zod";
import type { TagCreateSchema, TagUpdateSchema } from "@/server/schemas";

export const DEFAULT_TAGS: Array<{ category: string; name: string; color: string }> = [
  { category: "asset_tag", name: "starter", color: "#f59e0b" },
  { category: "asset_tag", name: "video_render", color: "#3b82f6" },
  { category: "asset_tag", name: "voiceover", color: "#a855f7" },
  { category: "asset_tag", name: "end_card", color: "#10b981" },
  { category: "asset_tag", name: "b-roll", color: "#06b6d4" },
  { category: "asset_tag", name: "logo", color: "#eab308" },
  { category: "asset_tag", name: "music", color: "#ec4899" },
  { category: "asset_tag", name: "sfx", color: "#f97316" },
  { category: "asset_tag", name: "cta_audio", color: "#84cc16" },
  { category: "asset_tag", name: "character", color: "#8b5cf6" },
  { category: "status_tag", name: "draft", color: "#71717a" },
  { category: "status_tag", name: "prepped", color: "#0ea5e9" },
  { category: "status_tag", name: "in_progress", color: "#3b82f6" },
  { category: "status_tag", name: "review", color: "#f59e0b" },
  { category: "status_tag", name: "needs_review", color: "#f59e0b" },
  { category: "status_tag", name: "needs_retake", color: "#ef4444" },
  { category: "status_tag", name: "approved", color: "#22c55e" },
  { category: "status_tag", name: "rendered", color: "#14b8a6" },
  { category: "project_tag", name: "snn", color: "#f43f5e" },
  { category: "project_tag", name: "client_ad", color: "#6366f1" },
];

export async function ensureDefaultTags() {
  const count = await prisma.configTag.count();
  if (count > 0) return;
  for (const t of DEFAULT_TAGS) {
    await prisma.configTag.upsert({
      where: { category_name: { category: t.category, name: t.name } },
      create: t,
      update: {},
    });
  }
}

export async function listTags(category?: string) {
  return prisma.configTag.findMany({
    where: category ? { category } : undefined,
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
}

export async function createTag(body: z.infer<typeof TagCreateSchema>) {
  return prisma.configTag.create({
    data: { category: body.category, name: body.name.trim().toLowerCase(), color: body.color ?? null },
  });
}

export async function updateTag(id: string, body: z.infer<typeof TagUpdateSchema>) {
  return prisma.configTag.update({
    where: { id },
    data: {
      ...(body.name !== undefined ? { name: body.name.trim().toLowerCase() } : {}),
      ...(body.color !== undefined ? { color: body.color } : {}),
    },
  });
}

export async function deleteTag(id: string) {
  return prisma.configTag.delete({ where: { id } });
}
