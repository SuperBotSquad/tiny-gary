import { prisma } from "@/server/db";
import { notFound } from "@/server/http";
import { slugify } from "@/lib/slug";
import { parseTags, serializeTags } from "@/lib/tags";
import { removeUnreferencedFiles } from "@/server/services/assets";
import type { z } from "zod";
import type { ProjectCreateSchema, ProjectUpdateSchema } from "@/server/schemas";

async function uniqueSlug(base: string, excludeId?: string): Promise<string> {
  let slug = slugify(base);
  let n = 2;
  for (;;) {
    const existing = await prisma.project.findUnique({ where: { slug } });
    if (!existing || existing.id === excludeId) return slug;
    slug = `${slugify(base)}-${n++}`;
  }
}

export async function listProjects() {
  const projects = await prisma.project.findMany({
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { videos: true, assets: true } } },
  });
  return projects.map((p) => ({ ...p, tags: parseTags(p.tags), videoCount: p._count.videos, assetCount: p._count.assets }));
}

export async function createProject(body: z.infer<typeof ProjectCreateSchema>) {
  const slug = await uniqueSlug(body.slug ?? body.title);
  const project = await prisma.project.create({
    data: {
      title: body.title,
      slug,
      description: body.description ?? null,
      status: body.status ?? "active",
      tags: serializeTags(body.tags),
    },
  });
  return { ...project, tags: parseTags(project.tags) };
}

export async function findProjectId(idOrSlug: string): Promise<string> {
  const p = await prisma.project.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] }, select: { id: true } });
  if (!p) throw notFound("Project");
  return p.id;
}

export async function getProject(idOrSlug: string) {
  const project = await prisma.project.findFirst({
    where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
    include: {
      videos: {
        orderBy: [{ order: "asc" }, { createdAt: "asc" }],
        include: {
          assemblies: { orderBy: { createdAt: "desc" }, take: 5 },
          _count: { select: { beats: true } },
          beats: {
            orderBy: { order: "asc" },
            include: {
              takes: {
                where: { isActive: true },
                include: { asset: { select: { thumbnailUrl: true, fileUrl: true, mediaType: true } } },
              },
            },
          },
        },
      },
      folders: { orderBy: { name: "asc" } },
      _count: { select: { assets: true } },
    },
  });
  if (!project) throw notFound("Project");
  return {
    ...project,
    tags: parseTags(project.tags),
    assetCount: project._count.assets,
    videos: project.videos.map((v) => {
      const latestMaster = v.assemblies.find((a) => a.type === "master_export" && a.status === "completed") ?? null;
      const latestPreview = v.assemblies.find((a) => a.type === "preview_proxy" && a.status === "completed") ?? null;
      const activeJob = v.assemblies.find((a) => a.status === "queued" || a.status === "processing") ?? null;
      const fallbackAsset = v.beats.flatMap((b) => b.takes).find((t) => t.asset.mediaType === "image" || t.asset.thumbnailUrl)?.asset;
      const fallbackPosterUrl = fallbackAsset?.thumbnailUrl ?? (fallbackAsset?.mediaType === "image" ? fallbackAsset.fileUrl : null);
      const { beats: _beats, ...videoRest } = v;
      void _beats;
      return { ...videoRest, beatCount: v._count.beats, latestMaster, latestPreview, activeJob, fallbackPosterUrl };
    }),
  };
}

export async function updateProject(id: string, body: z.infer<typeof ProjectUpdateSchema>) {
  const data: Record<string, unknown> = {};
  if (body.title !== undefined) data.title = body.title;
  if (body.description !== undefined) data.description = body.description;
  if (body.status !== undefined) data.status = body.status;
  if (body.tags !== undefined) data.tags = serializeTags(body.tags);
  if (body.slug !== undefined) data.slug = await uniqueSlug(body.slug, id);
  const project = await prisma.project.update({ where: { id }, data });
  return { ...project, tags: parseTags(project.tags) };
}

export async function deleteProject(id: string) {
  // The project's asset rows cascade away with it; capture their files first so media that no
  // other catalog entry points at is removed from disk instead of being orphaned.
  const assets = await prisma.asset.findMany({ where: { projectId: id }, select: { fileUrl: true, proxyUrl: true } });
  await prisma.project.delete({ where: { id } });
  const seen = new Set<string>();
  for (const a of assets) {
    if (seen.has(a.fileUrl)) continue;
    seen.add(a.fileUrl);
    await removeUnreferencedFiles(a.fileUrl, a.proxyUrl);
  }
  return { ok: true };
}
