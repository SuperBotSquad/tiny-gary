import path from "node:path";
import { createReadStream } from "node:fs";
import { prisma } from "@/server/db";
import type { Prisma } from "@prisma/client";
import { badRequest, notFound } from "@/server/http";
import type { Actor } from "@/server/auth/actor";
import { emitEvent } from "@/server/services/events";
import { ingestAsset, serializeAsset } from "@/server/services/assets";
import { ffmpeg } from "@/server/media/ffmpeg";
import { ensureStorage, removeQuietly, resolveUploadPath, storagePath, uniqueName } from "@/server/media/storage";
import { parseTags } from "@/lib/tags";
import type { z } from "zod";
import type { TakeCreateSchema, TakeUpdateSchema } from "@/server/schemas";

export function isReferenceTag(tag?: string | null): boolean {
  if (!tag) return false;
  const lower = tag.toLowerCase();
  return lower === "reference" || lower.startsWith("ref");
}

/**
 * For visual categories ("start_image", "stop_image", "video"):
 * exactly ONE take can be active/winner per category.
 * For audio and reference takes: multi-active is supported (audio stems stack and reference assets can be concurrently active),
 * so siblings are NOT deactivated.
 */
async function deactivateVisualSiblings(beatId: string, category: "start_image" | "stop_image" | "video", exceptId: string) {
  let whereCategory: Prisma.TakeWhereInput = {};
  if (category === "video") {
    whereCategory = {
      NOT: { tag: { startsWith: "ref" } },
      OR: [
        { tag: "video" },
        { asset: { mediaType: "video" } },
      ],
    };
  } else if (category === "start_image") {
    whereCategory = {
      NOT: { tag: { startsWith: "ref" } },
      OR: [
        { tag: { in: ["start_image", "starter", "image"] } },
        { asset: { mediaType: "image" }, tag: { not: "stop_image" } },
      ],
    };
  } else if (category === "stop_image") {
    whereCategory = { tag: "stop_image" };
  }

  // Deactivate all active siblings in this category
  await prisma.take.updateMany({
    where: {
      beatId,
      id: { not: exceptId },
      isActive: true,
      ...whereCategory,
    },
    data: { isActive: false },
  });

  // Demote any sibling in this category that was marked "winner"
  await prisma.take.updateMany({
    where: {
      beatId,
      id: { not: exceptId },
      rating: "winner",
      ...whereCategory,
    },
    data: { rating: null },
  });
}

export async function addTake(beatId: string, body: z.infer<typeof TakeCreateSchema>, actor: Actor) {
  const beat = await prisma.beat.findUnique({
    where: { id: beatId },
    include: {
      video: { select: { id: true, projectId: true, title: true } },
      takes: { select: { id: true, tag: true, isActive: true, assetId: true, asset: { select: { mediaType: true } } } },
    },
  });
  if (!beat) throw notFound("Beat");
  const asset = await prisma.asset.findUnique({ where: { id: body.assetId } });
  if (!asset) throw notFound("Asset");

  const isAudio = asset.mediaType === "audio";
  const tag =
    body.tag ??
    (asset.tags?.includes("starter")
      ? "starter"
      : asset.tags?.includes("video_render")
      ? "video_render"
      : asset.mediaType === "image"
      ? "starter"
      : asset.mediaType === "audio"
      ? "audio_voice"
      : "video_render");

  // Idempotency check: if a take with this (beatId, assetId, tag) already exists, update it rather than inserting a duplicate
  const existing = await prisma.take.findUnique({
    where: {
      beatId_assetId_tag: {
        beatId,
        assetId: body.assetId,
        tag,
      },
    },
    include: { asset: true },
  });

  if (existing) {
    const updateData: Record<string, unknown> = {};
    if (body.label !== undefined) updateData.label = body.label;
    if (body.isActive !== undefined) updateData.isActive = body.isActive;
    if (body.rating !== undefined) updateData.rating = body.rating;
    if (body.feedback !== undefined) updateData.feedback = body.feedback;
    if (body.inPoint !== undefined) updateData.inPoint = body.inPoint;
    if (body.outPoint !== undefined) updateData.outPoint = body.outPoint;
    if (body.volumeDb !== undefined) updateData.volumeDb = body.volumeDb;
    if (body.playPastBeat !== undefined) updateData.playPastBeat = body.playPastBeat;
    if (body.muted !== undefined) updateData.muted = body.muted;
    if (body.notes !== undefined) updateData.notes = body.notes;

    const updated = await prisma.take.update({
      where: { id: existing.id },
      data: updateData,
      include: { asset: true },
    });

    const isReference = isReferenceTag(tag);
    if (updated.isActive && !isAudio && !isReference) {
      const cat = tag === "stop_image" ? "stop_image" : asset.mediaType === "video" ? "video" : "start_image";
      await deactivateVisualSiblings(beatId, cat, updated.id);
    }

    return { ...updated, asset: serializeAsset(updated.asset, { withWaveform: true }) };
  }

  const isReference = isReferenceTag(tag);
  const groupHasActive = beat.takes.some((t) => (t.tag === tag || (isAudio && t.asset.mediaType === "audio")) && t.isActive);
  const isActive = body.isActive ?? (!isReference ? !groupHasActive : true);

  const created = await prisma.$transaction(async (tx) => {
    const maxTake = await tx.take.aggregate({
      where: { beatId },
      _max: { takeNumber: true },
    });
    const takeNumber = (maxTake._max.takeNumber ?? 0) + 1;

    const take = await tx.take.create({
      data: {
        beatId,
        assetId: body.assetId,
        tag,
        takeNumber,
        label: body.label ?? `Take ${takeNumber}`,
        isActive,
        rating: body.rating ?? (isReference ? null : asset.mediaType === "video" ? "needs_review" : null),
        feedback: body.feedback ?? null,
        inPoint: body.inPoint ?? 0,
        outPoint: body.outPoint ?? null,
        volumeDb: body.volumeDb ?? 0.0,
        playPastBeat: body.playPastBeat ?? false,
        muted: body.muted ?? false,
        notes: body.notes ?? null,
        createdBy: actor.id,
      },
      include: { asset: true },
    });

    if (isActive && !isAudio && !isReference) {
      const cat = tag === "stop_image" ? "stop_image" : asset.mediaType === "video" ? "video" : "start_image";
      if (cat === "video") {
        await tx.take.updateMany({
          where: {
            beatId,
            id: { not: take.id },
            isActive: true,
            NOT: { tag: { startsWith: "ref" } },
            OR: [
              { tag: { in: ["video", "video_render"] } },
              { asset: { mediaType: "video" } },
            ],
          },
          data: { isActive: false },
        });
      } else if (cat === "start_image") {
        await tx.take.updateMany({
          where: {
            beatId,
            id: { not: take.id },
            isActive: true,
            NOT: { tag: { startsWith: "ref" } },
            OR: [
              { tag: { in: ["start_image", "starter", "image"] } },
              { asset: { mediaType: "image" }, tag: { not: "stop_image" } },
            ],
          },
          data: { isActive: false },
        });
      } else if (cat === "stop_image") {
        await tx.take.updateMany({
          where: {
            beatId,
            id: { not: take.id },
            isActive: true,
            tag: "stop_image",
          },
          data: { isActive: false },
        });
      }
    }

    if (beat.status === "draft") {
      await tx.beat.update({ where: { id: beatId }, data: { status: "prepped" } });
    }

    return take;
  });

  await emitEvent({
    projectId: beat.video.projectId,
    videoId: beat.video.id,
    beatId,
    eventType: "take_staged",
    actor,
    message: `${actor.name} staged ${created.label} (${tag}) on ${beat.title ?? `Beat ${beat.order}`}`,
    payload: { takeId: created.id, assetId: asset.id, tag, isActive },
  });

  return { ...created, asset: serializeAsset(created.asset, { withWaveform: true }) };
}

export async function updateTake(id: string, body: z.infer<typeof TakeUpdateSchema>) {
  const before = await prisma.take.findUnique({ where: { id }, include: { asset: true } });
  if (!before) throw notFound("Take");

  const isBeforeReference = isReferenceTag(before.tag);
  const data: Record<string, unknown> = { ...body };
  // If explicitly deactivating a take without specifying rating, clear winner rating if it had one
  if (body.isActive === false && body.rating === undefined && before.rating === "winner") {
    data.rating = null;
  }
  // If activating a visual take without specifying rating, automatically promote to winner (unless audio or reference)
  if (body.isActive === true && body.rating === undefined && before.asset.mediaType !== "audio" && !isBeforeReference) {
    data.rating = "winner";
  }

  const take = await prisma.take.update({ where: { id }, data, include: { asset: true } });
  const isTakeReference = isReferenceTag(take.tag);
  if ((take.isActive || take.rating === "winner") && take.asset.mediaType !== "audio" && !isTakeReference) {
    const cat = take.tag === "stop_image" ? "stop_image" : take.asset.mediaType === "video" ? "video" : "start_image";
    await deactivateVisualSiblings(take.beatId, cat, take.id);
  }
  return { ...take, asset: serializeAsset(take.asset, { withWaveform: true }) };
}

export async function deleteTake(id: string) {
  await prisma.take.delete({ where: { id } });
  return { ok: true };
}

export async function bulkSelectTakes(videoId: string, mediaType: "video" | "image") {
  const beats = await prisma.beat.findMany({
    where: { videoId },
    include: {
      takes: {
        where: { asset: { mediaType } },
        orderBy: [{ takeNumber: "desc" }],
      },
    },
  });

  return await prisma.$transaction(async (tx) => {
    let count = 0;
    for (const beat of beats) {
      if (beat.takes.length === 0) continue;
      // Prefer winner rating, then latest take
      const target = beat.takes.find((t) => t.rating === "winner") ?? beat.takes[0];
      if (target) {
        await tx.take.update({
          where: { id: target.id },
          data: { isActive: true },
        });
        const cat = target.tag === "stop_image" ? "stop_image" : mediaType === "video" ? "video" : "start_image";
        if (cat === "video") {
          await tx.take.updateMany({
            where: {
              beatId: beat.id,
              id: { not: target.id },
              isActive: true,
              OR: [
                { tag: { in: ["video", "video_render"] } },
                { asset: { mediaType: "video" } },
              ],
            },
            data: { isActive: false },
          });
        } else if (cat === "start_image") {
          await tx.take.updateMany({
            where: {
              beatId: beat.id,
              id: { not: target.id },
              isActive: true,
              OR: [
                { tag: { in: ["start_image", "starter", "image"] } },
                { asset: { mediaType: "image" }, tag: { not: "stop_image" } },
              ],
            },
            data: { isActive: false },
          });
        } else if (cat === "stop_image") {
          await tx.take.updateMany({
            where: {
              beatId: beat.id,
              id: { not: target.id },
              isActive: true,
              tag: "stop_image",
            },
            data: { isActive: false },
          });
        }
        count++;
      }
    }
    return { ok: true, count };
  });
}

export async function normalizeVideoTakes(videoId: string) {
  const takes = await prisma.take.findMany({
    where: { beat: { videoId } },
    include: { asset: true },
  });

  let count = 0;
  for (const t of takes) {
    let targetTag = t.tag;
    if (t.asset.mediaType === "video") {
      targetTag = "video";
    } else if (t.asset.mediaType === "audio") {
      targetTag = "audio";
    } else if (t.asset.mediaType === "image") {
      const name = (t.asset.name + " " + (t.label ?? "")).toLowerCase();
      if (name.includes("stop") || name.includes("end_frame") || name.includes("end frame")) {
        targetTag = "stop_image";
      } else {
        targetTag = "start_image";
      }
    }
    if (targetTag !== t.tag) {
      await prisma.take.update({ where: { id: t.id }, data: { tag: targetTag } });
      count++;
    }
  }
  return { ok: true, count };
}


export async function bulkUnselectTakes(videoId: string, filter: { mediaType?: "video" | "image" | "audio" | "all"; tag?: string }) {
  const whereClause: Prisma.TakeWhereInput = {
    beat: { videoId },
    isActive: true,
  };
  if (filter.mediaType === "all") {
    whereClause.OR = [
      { asset: { mediaType: { in: ["video", "image"] } } },
      { tag: { in: ["video", "video_render", "starter", "image"] } },
    ];
  } else if (filter.mediaType === "video") {
    whereClause.OR = [
      { tag: { in: ["video", "video_render"] } },
      { asset: { mediaType: "video" } },
    ];
  } else if (filter.mediaType === "image") {
    whereClause.OR = [
      { tag: { in: ["starter", "image"] } },
      { asset: { mediaType: "image" } },
    ];
  } else if (filter.mediaType === "audio") {
    whereClause.OR = [
      { tag: { in: ["audio", "audio_voice"] } },
      { asset: { mediaType: "audio" } },
    ];
  } else if (filter.tag) {
    whereClause.tag = filter.tag;
  }

  const result = await prisma.take.updateMany({
    where: whereClause,
    data: { isActive: false },
  });

  return { ok: true, count: result.count };
}

/**
 * Render a horizontally mirrored copy of an image or video take with FFmpeg, ingest it as a new
 * (generated) asset in the same project and stage it on the same beat as a new candidate take.
 * The original take and its active state are left untouched; the copy starts inactive.
 */
export async function flipTake(id: string, actor: Actor) {
  const take = await prisma.take.findUnique({
    where: { id },
    include: { asset: true, beat: { select: { video: { select: { projectId: true } } } } },
  });
  if (!take) throw notFound("Take");
  const asset = take.asset;
  if (asset.mediaType !== "image" && asset.mediaType !== "video") {
    throw badRequest("Only image and video takes can be flipped");
  }
  const src = resolveUploadPath(asset.fileUrl);
  if (!src) throw badRequest("The take's media file is not available on this server");

  await ensureStorage();
  const isVideo = asset.mediaType === "video";
  const stem = path.basename(asset.name, path.extname(asset.name));
  const ext = isVideo ? ".mp4" : path.extname(asset.name) || ".png";
  const outName = `${stem}_flipped${ext}`;
  const tmp = storagePath("tmp", uniqueName(outName));

  const args = ["-y", "-hide_banner", "-loglevel", "error", "-nostats", "-i", src, "-vf", "hflip"];
  if (isVideo) {
    args.push("-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "192k");
  } else {
    args.push("-frames:v", "1");
  }
  args.push(tmp);

  const result = await ffmpeg(args, { timeoutMs: 15 * 60 * 1000 });
  if (result.code !== 0) {
    await removeQuietly(tmp);
    throw badRequest(`Flip failed: ${result.stderr.trim().slice(-500) || `ffmpeg exited with code ${result.code}`}`);
  }

  let ingested: Awaited<ReturnType<typeof ingestAsset>>;
  try {
    ingested = await ingestAsset(
      {
        projectId: take.beat.video.projectId,
        name: outName,
        mediaType: asset.mediaType,
        tags: [...parseTags(asset.tags), "flipped"],
        sourceType: "generated",
        generatorModel: "ffmpeg hflip",
        inputAssetIds: [asset.id],
        paramsJson: { operation: "hflip", sourceTakeId: take.id, sourceAssetId: asset.id },
        notes: `Horizontal flip of ${asset.name}`,
      },
      { name: outName, mimeType: isVideo ? "video/mp4" : asset.mimeType, stream: createReadStream(tmp) },
      actor,
    );
  } finally {
    await removeQuietly(tmp);
  }

  return addTake(
    take.beatId,
    {
      assetId: ingested.asset.id,
      tag: take.tag ?? undefined,
      label: `${take.label ?? `Take ${take.takeNumber}`} (flipped)`,
      isActive: false,
      inPoint: take.inPoint,
      outPoint: take.outPoint,
      volumeDb: take.volumeDb,
      playPastBeat: take.playPastBeat,
      muted: take.muted,
      notes: take.notes ?? undefined,
    },
    actor,
  );
}
