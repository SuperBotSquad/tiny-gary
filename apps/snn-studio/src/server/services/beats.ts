import { prisma } from "@/server/db";
import { notFound } from "@/server/http";
import type { Actor } from "@/server/auth/actor";
import { emitEvent } from "@/server/services/events";
import type { z } from "zod";
import type { BeatCreateSchema, BeatUpdateSchema, CommentCreateSchema } from "@/server/schemas";

export async function reindexBeats(videoId: string) {
  const beats = await prisma.beat.findMany({ where: { videoId }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] });
  await prisma.$transaction(
    beats.map((b, i) => prisma.beat.update({ where: { id: b.id }, data: { order: i + 1 } })).filter(Boolean),
  );
}

export async function addBeat(videoId: string, body: z.infer<typeof BeatCreateSchema>) {
  const video = await prisma.video.findUnique({ where: { id: videoId }, select: { id: true } });
  if (!video) throw notFound("Video");

  return await prisma.$transaction(async (tx) => {
    const max = await tx.beat.aggregate({ where: { videoId }, _max: { order: true } });
    const nextOrder = (max._max.order ?? 0) + 1;
    const order = body.order ? Math.min(body.order, nextOrder) : nextOrder;
    if (order < nextOrder) {
      await tx.beat.updateMany({ where: { videoId, order: { gte: order } }, data: { order: { increment: 1 } } });
    }
    return tx.beat.create({
      data: {
        videoId,
        order,
        title: body.title ?? `Beat ${order}`,
        scriptText: body.scriptText ?? null,
        character: body.character ?? null,
        duration: body.duration ?? 5,
        status: body.status ?? "draft",
        // Same precedence as updateBeat: `directorNotes` wins, `notes` is its legacy alias.
        directorNotes: body.directorNotes ?? body.notes ?? null,
      },
    });
  });
}

export async function updateBeat(id: string, body: z.infer<typeof BeatUpdateSchema>, actor: Actor) {
  const before = await prisma.beat.findUnique({ where: { id }, include: { video: { select: { projectId: true, title: true } } } });
  if (!before) throw notFound("Beat");
  const { notes, directorNotes, order, videoId, ...rest } = body;
  const data: Record<string, unknown> = { ...rest };
  if (directorNotes !== undefined) data.directorNotes = directorNotes;
  else if (notes !== undefined) data.directorNotes = notes;

  const moving = videoId !== undefined && videoId !== before.videoId;
  if (moving) {
    const target = await prisma.video.findUnique({ where: { id: videoId }, select: { id: true } });
    if (!target) throw notFound("Target video");
  }

  const beat = await prisma.$transaction(async (tx) => {
    if (moving) {
      // Takes and comments hang off the beat, so they travel with it. Close the gap it leaves
      // behind, then open a slot at its position in the target video (default: the end).
      await tx.beat.updateMany({
        where: { videoId: before.videoId, order: { gt: before.order } },
        data: { order: { decrement: 1 } },
      });
      const count = await tx.beat.count({ where: { videoId } });
      const target = Math.max(1, Math.min(order ?? count + 1, count + 1));
      await tx.beat.updateMany({ where: { videoId, order: { gte: target } }, data: { order: { increment: 1 } } });
      data.videoId = videoId;
      data.order = target;
    } else if (order !== undefined && order !== before.order) {
      const count = await tx.beat.count({ where: { videoId: before.videoId } });
      const target = Math.max(1, Math.min(order, count));
      if (target < before.order) {
        await tx.beat.updateMany({
          where: { videoId: before.videoId, order: { gte: target, lt: before.order } },
          data: { order: { increment: 1 } },
        });
      } else {
        await tx.beat.updateMany({
          where: { videoId: before.videoId, order: { gt: before.order, lte: target } },
          data: { order: { decrement: 1 } },
        });
      }
      data.order = target;
    }

    return tx.beat.update({ where: { id }, data });
  });

  if (body.status && body.status !== before.status) {
    const label = beat.title ?? `Beat ${beat.order}`;
    if (body.status === "approved") {
      await emitEvent({
        projectId: before.video.projectId,
        videoId: beat.videoId,
        beatId: beat.id,
        eventType: "beat_approved",
        actor,
        message: `${actor.name} approved ${label} in "${before.video.title}"`,
      });
    } else if (body.status === "needs_retake") {
      await emitEvent({
        projectId: before.video.projectId,
        videoId: beat.videoId,
        beatId: beat.id,
        eventType: "retake_requested",
        actor,
        message: `${actor.name} requested a retake on ${label} in "${before.video.title}"`,
        payload: { directorNotes: beat.directorNotes },
      });
    }
  }
  return beat;
}

export async function duplicateBeat(id: string, actor: Actor) {
  const source = await prisma.beat.findUnique({
    where: { id },
    include: {
      takes: true,
      video: { select: { id: true, projectId: true, title: true } },
    },
  });
  if (!source) throw notFound("Beat");

  return await prisma.$transaction(async (tx) => {
    const newOrder = source.order + 1;
    // Shift subsequent beats in this video
    await tx.beat.updateMany({
      where: { videoId: source.videoId, order: { gte: newOrder } },
      data: { order: { increment: 1 } },
    });

    const newBeat = await tx.beat.create({
      data: {
        videoId: source.videoId,
        order: newOrder,
        title: source.title ? `${source.title} (Copy)` : `Beat ${newOrder}`,
        scriptText: source.scriptText,
        character: source.character,
        duration: source.duration,
        status: "draft",
        directorNotes: source.directorNotes,
      },
    });

    for (const take of source.takes) {
      await tx.take.create({
        data: {
          beatId: newBeat.id,
          assetId: take.assetId,
          tag: take.tag,
          takeNumber: take.takeNumber,
          label: take.label,
          isActive: take.isActive,
          rating: take.rating,
          feedback: take.feedback,
          inPoint: take.inPoint,
          outPoint: take.outPoint,
          volumeDb: take.volumeDb,
          playPastBeat: take.playPastBeat,
          notes: take.notes,
          createdBy: actor.id,
        },
      });
    }

    return tx.beat.findUnique({
      where: { id: newBeat.id },
      include: { takes: { include: { asset: true } } },
    });
  });
}

export async function deleteBeat(id: string) {
  const beat = await prisma.beat.findUnique({ where: { id } });
  if (!beat) throw notFound("Beat");
  await prisma.beat.delete({ where: { id } });
  await reindexBeats(beat.videoId);
  return { ok: true };
}

export async function addComment(videoId: string, beatId: string, body: z.infer<typeof CommentCreateSchema>, actor: Actor) {
  const beat = await prisma.beat.findFirst({
    where: { id: beatId, videoId },
    include: { video: { select: { projectId: true, title: true } } },
  });
  if (!beat) throw notFound("Beat");
  const comment = await prisma.comment.create({
    data: {
      beatId,
      authorName: actor.name,
      authorType: actor.type,
      timecode: body.timecode ?? null,
      content: body.content,
    },
  });
  const label = beat.title ?? `Beat ${beat.order}`;
  if (body.requestRetake) {
    const notes = [beat.directorNotes, `${actor.name}: ${body.content}`].filter(Boolean).join("\n");
    await prisma.beat.update({ where: { id: beatId }, data: { status: "needs_retake", directorNotes: notes } });
    await emitEvent({
      projectId: beat.video.projectId,
      videoId,
      beatId,
      eventType: "retake_requested",
      actor,
      message: `${actor.name} flagged ${label} for retake: ${body.content}`,
      payload: { commentId: comment.id, note: body.content },
    });
  } else {
    await emitEvent({
      projectId: beat.video.projectId,
      videoId,
      beatId,
      eventType: "comment_added",
      actor,
      message: `${actor.name} commented on ${label}: ${body.content.slice(0, 140)}`,
      payload: { commentId: comment.id },
    });
  }
  return comment;
}

export async function resolveComment(id: string, resolved: boolean) {
  return prisma.comment.update({ where: { id }, data: { resolved } });
}

export async function updateComment(id: string, data: { content?: string; resolved?: boolean }) {
  return prisma.comment.update({
    where: { id },
    data: {
      ...(typeof data.resolved === "boolean" ? { resolved: data.resolved } : {}),
      ...(typeof data.content === "string" ? { content: data.content.trim() } : {}),
    },
  });
}

export async function deleteComment(id: string) {
  return prisma.comment.delete({ where: { id } });
}
