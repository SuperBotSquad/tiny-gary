import { prisma } from "@/server/db";
import { notFound } from "@/server/http";
import type { Actor } from "@/server/auth/actor";
import { emitEvent } from "@/server/services/events";
import { serializeAsset } from "@/server/services/assets";
import { splitScript } from "@/lib/script-split";
import { slugify } from "@/lib/slug";
import type { z } from "zod";
import type { ImportScriptSchema, VideoCloneSchema, VideoCreateSchema, VideoUpdateSchema } from "@/server/schemas";

export const DEFAULT_TRACKS = [
  { trackType: "V1_MAIN_VIDEO", name: "Main Video", order: 1 },
  { trackType: "V2_OVERLAY", name: "Overlays / End Cards", order: 2 },
  { trackType: "A1_DIALOGUE", name: "Dialogue", order: 3 },
  { trackType: "A2_MUSIC_SFX", name: "Music / SFX", order: 4 },
] as const;

export async function createVideo(projectId: string, body: z.infer<typeof VideoCreateSchema>, actor: Actor) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw notFound("Project");
  const count = await prisma.video.count({ where: { projectId } });
  const video = await prisma.video.create({
    data: {
      projectId,
      title: body.title,
      slug: body.slug ?? slugify(body.title),
      status: body.status ?? "draft",
      aspectRatio: body.aspectRatio ?? "16:9",
      targetDuration: body.targetDuration ?? null,
      fps: body.fps ?? 30,
      order: count + 1,
      timelineTracks: { create: DEFAULT_TRACKS.map((t) => ({ ...t })) },
    },
    include: { timelineTracks: { orderBy: { order: "asc" } } },
  });
  await emitEvent({
    projectId,
    videoId: video.id,
    eventType: "video_created",
    actor,
    message: `${actor.name} created video "${video.title}"`,
  });
  return video;
}

export async function getVideoFull(id: string) {
  const video = await prisma.video.findUnique({
    where: { id },
    include: {
      project: { select: { id: true, title: true, slug: true } },
      beats: {
        orderBy: { order: "asc" },
        include: {
          takes: { orderBy: { takeNumber: "asc" }, include: { asset: true } },
          comments: { orderBy: { createdAt: "asc" } },
        },
      },
      timelineTracks: {
        orderBy: { order: "asc" },
        include: { clips: { orderBy: { startTime: "asc" }, include: { asset: true } } },
      },
      assemblies: { orderBy: { createdAt: "desc" }, take: 10 },
    },
  });
  if (!video) throw notFound("Video");
  return {
    ...video,
    beats: video.beats.map((b) => ({
      ...b,
      takes: b.takes.map((t) => ({ ...t, asset: t.asset ? serializeAsset(t.asset, { withWaveform: true }) : null })),
    })),
    timelineTracks: video.timelineTracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => ({ ...c, asset: c.asset ? serializeAsset(c.asset, { withWaveform: true }) : null })),
    })),
  };
}

export async function updateVideo(id: string, body: z.infer<typeof VideoUpdateSchema>, actor: Actor) {
  const before = await prisma.video.findUnique({ where: { id } });
  if (!before) throw notFound("Video");
  const video = await prisma.video.update({ where: { id }, data: body });
  if (body.status && body.status !== before.status) {
    await emitEvent({
      projectId: video.projectId,
      videoId: id,
      eventType: "video_status_changed",
      actor,
      message: `${actor.name} set "${video.title}" to ${body.status}`,
      payload: { from: before.status, to: body.status },
    });
  }
  return video;
}

export async function deleteVideo(id: string) {
  await prisma.video.delete({ where: { id } });
  return { ok: true };
}

export async function cloneVideo(id: string, body: z.infer<typeof VideoCloneSchema>, actor: Actor) {
  const src = await prisma.video.findUnique({
    where: { id },
    include: {
      beats: { orderBy: { order: "asc" }, include: { takes: true } },
      timelineTracks: { orderBy: { order: "asc" }, include: { clips: true } },
    },
  });
  if (!src) throw notFound("Video");
  const count = await prisma.video.count({ where: { projectId: src.projectId } });
  const title = body.title ?? `${src.title} (Copy)`;

  const clone = await prisma.$transaction(async (tx) => {
    const video = await tx.video.create({
      data: {
        projectId: src.projectId,
        title,
        slug: slugify(title),
        status: "draft",
        aspectRatio: src.aspectRatio,
        targetDuration: src.targetDuration,
        fps: src.fps,
        order: count + 1,
      },
    });
    for (const beat of src.beats) {
      await tx.beat.create({
        data: {
          videoId: video.id,
          order: beat.order,
          title: beat.title,
          scriptText: beat.scriptText,
          character: beat.character,
          duration: beat.duration,
          status: beat.status === "needs_retake" ? "needs_retake" : beat.status,
          directorNotes: beat.directorNotes,
          takes: {
            create: beat.takes.map((t) => ({
              assetId: t.assetId,
              tag: t.tag,
              takeNumber: t.takeNumber,
              label: t.label,
              isActive: t.isActive,
              rating: t.rating,
              inPoint: t.inPoint,
              outPoint: t.outPoint,
              notes: t.notes,
              createdBy: t.createdBy,
            })),
          },
        },
      });
    }
    for (const track of src.timelineTracks) {
      await tx.timelineTrack.create({
        data: {
          videoId: video.id,
          trackType: track.trackType,
          name: track.name,
          order: track.order,
          muted: track.muted,
          volume: track.volume,
          clips: {
            create: track.clips.map((c) => ({
              assetId: c.assetId,
              name: c.name,
              startTime: c.startTime,
              duration: c.duration,
              inPoint: c.inPoint,
              outPoint: c.outPoint,
              volume: c.volume,
              opacity: c.opacity,
            })),
          },
        },
      });
    }
    return video;
  });

  await emitEvent({
    projectId: src.projectId,
    videoId: clone.id,
    eventType: "video_created",
    actor,
    message: `${actor.name} cloned "${src.title}" as "${clone.title}"`,
    payload: { sourceVideoId: src.id },
  });
  return getVideoFull(clone.id);
}

export async function importScript(id: string, body: z.infer<typeof ImportScriptSchema>) {
  const video = await prisma.video.findUnique({ where: { id }, include: { beats: { select: { order: true } } } });
  if (!video) throw notFound("Video");
  const startOrder = body.replace ? 1 : video.beats.reduce((m, b) => Math.max(m, b.order), 0) + 1;
  const beats = splitScript(body.rawText, {
    startOrder,
    defaultCharacter: body.character ?? null,
    defaultDuration: body.defaultDuration,
  });
  await prisma.$transaction(async (tx) => {
    if (body.replace) await tx.beat.deleteMany({ where: { videoId: id } });
    for (const b of beats) {
      await tx.beat.create({
        data: {
          videoId: id,
          order: b.order,
          title: b.title,
          scriptText: b.scriptText,
          character: b.character,
          duration: b.duration,
          status: "draft",
        },
      });
    }
    if (beats.length) await tx.video.update({ where: { id }, data: { status: video.status === "draft" ? "in_progress" : video.status } });
  });
  return prisma.beat.findMany({ where: { videoId: id }, orderBy: { order: "asc" } });
}
