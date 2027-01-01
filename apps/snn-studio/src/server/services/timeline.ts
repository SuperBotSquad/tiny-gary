import { prisma } from "@/server/db";
import { planBeat } from "@/lib/beat-visual";
import { badRequest, notFound } from "@/server/http";
import { serializeAsset } from "@/server/services/assets";
import { DEFAULT_TRACKS } from "@/server/services/videos";
import { computeTimelineDuration } from "@/server/assembly/graph";
import type { z } from "zod";
import type { ClipCreateSchema, ClipUpdateSchema, TrackUpsertSchema } from "@/server/schemas";

export async function getTimeline(videoId: string) {
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    include: {
      timelineTracks: {
        orderBy: { order: "asc" },
        include: { clips: { orderBy: { startTime: "asc" }, include: { asset: true } } },
      },
    },
  });
  if (!video) throw notFound("Video");
  const allClips = video.timelineTracks.flatMap((t) => t.clips);
  return {
    videoId,
    aspectRatio: video.aspectRatio,
    fps: video.fps,
    targetDuration: video.targetDuration,
    duration: computeTimelineDuration(allClips, 0),
    tracks: video.timelineTracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => ({ ...c, asset: serializeAsset(c.asset, { withWaveform: true, allWaveforms: true }) })),
    })),
  };
}

export async function upsertTrack(body: z.infer<typeof TrackUpsertSchema>) {
  if (body.id) {
    const { id, videoId: _videoId, ...data } = body;
    void _videoId;
    return prisma.timelineTrack.update({ where: { id }, data, include: { clips: true } });
  }
  if (!body.videoId || !body.trackType) throw badRequest("videoId and trackType are required to create a track");
  const video = await prisma.video.findUnique({ where: { id: body.videoId }, select: { id: true } });
  if (!video) throw notFound("Video");
  const count = await prisma.timelineTrack.count({ where: { videoId: body.videoId } });
  const def = DEFAULT_TRACKS.find((t) => t.trackType === body.trackType);
  return prisma.timelineTrack.create({
    data: {
      videoId: body.videoId,
      trackType: body.trackType,
      name: body.name ?? def?.name ?? body.trackType,
      order: body.order ?? count + 1,
      muted: body.muted ?? false,
      volume: body.volume ?? 1,
    },
    include: { clips: true },
  });
}

export async function deleteTrack(id: string) {
  await prisma.timelineTrack.delete({ where: { id } });
  return { ok: true };
}

function clampToSource(duration: number | null, inPoint: number, outPoint: number) {
  if (duration == null) return { inPoint, outPoint };
  const i = Math.min(Math.max(0, inPoint), Math.max(0, duration - 0.01));
  const o = Math.min(Math.max(outPoint, i + 0.01), duration);
  return { inPoint: i, outPoint: o };
}

export async function addClip(body: z.infer<typeof ClipCreateSchema>) {
  const [track, asset] = await Promise.all([
    prisma.timelineTrack.findUnique({ where: { id: body.trackId } }),
    prisma.asset.findUnique({ where: { id: body.assetId } }),
  ]);
  if (!track) throw notFound("Track");
  if (!asset) throw notFound("Asset");
  const isImage = asset.mediaType === "image";
  const inPoint = body.inPoint ?? 0;
  let outPoint = body.outPoint ?? inPoint + body.duration;
  let duration = body.duration;
  if (!isImage) {
    const c = clampToSource(asset.duration, inPoint, outPoint);
    outPoint = c.outPoint;
    duration = Math.min(duration, c.outPoint - c.inPoint);
  }
  const clip = await prisma.timelineClip.create({
    data: {
      trackId: body.trackId,
      assetId: body.assetId,
      name: body.name ?? asset.name,
      startTime: body.startTime,
      duration,
      inPoint,
      outPoint,
      volume: body.volume ?? 1,
      opacity: body.opacity ?? 1,
    },
    include: { asset: true },
  });
  return { ...clip, asset: serializeAsset(clip.asset, { withWaveform: true }) };
}

export async function updateClip(id: string, body: z.infer<typeof ClipUpdateSchema>) {
  const before = await prisma.timelineClip.findUnique({ where: { id }, include: { asset: true } });
  if (!before) throw notFound("Clip");
  if (body.trackId) {
    const track = await prisma.timelineTrack.findUnique({ where: { id: body.trackId } });
    if (!track) throw notFound("Track");
  }
  const isImage = before.asset.mediaType === "image";
  let inPoint = body.inPoint ?? before.inPoint;
  let outPoint = body.outPoint ?? before.outPoint;
  let duration = body.duration ?? before.duration;

  if (body.duration !== undefined && body.outPoint === undefined) outPoint = inPoint + duration;
  else if ((body.inPoint !== undefined || body.outPoint !== undefined) && body.duration === undefined) duration = outPoint - inPoint;

  if (!isImage) {
    const c = clampToSource(before.asset.duration, inPoint, outPoint);
    inPoint = c.inPoint;
    outPoint = c.outPoint;
    duration = Math.min(duration, outPoint - inPoint);
  }
  if (duration <= 0) throw badRequest("Clip duration must be positive");

  const clip = await prisma.timelineClip.update({
    where: { id },
    data: {
      ...(body.trackId !== undefined ? { trackId: body.trackId } : {}),
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.startTime !== undefined ? { startTime: body.startTime } : {}),
      ...(body.volume !== undefined ? { volume: body.volume } : {}),
      ...(body.opacity !== undefined ? { opacity: body.opacity } : {}),
      inPoint,
      outPoint,
      duration,
    },
    include: { asset: true },
  });
  return { ...clip, asset: serializeAsset(clip.asset, { withWaveform: true }) };
}

export async function deleteClip(id: string) {
  await prisma.timelineClip.delete({ where: { id } });
  return { ok: true };
}

/**
 * Lay the active takes of each beat onto the timeline in order:
 * video/image takes on V1, audio takes on A1. Returns the refreshed timeline.
 */
export async function layoutFromBeats(videoId: string, clear = true) {
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    include: {
      beats: { orderBy: { order: "asc" }, include: { takes: { include: { asset: true } } } },
      timelineTracks: true,
    },
  });
  if (!video) throw notFound("Video");

  return await prisma.$transaction(async (tx) => {
    let v1 = video.timelineTracks.find((t) => t.trackType === "V1_MAIN_VIDEO");
    let a1 = video.timelineTracks.find((t) => t.trackType === "A1_DIALOGUE");
    let a2 = video.timelineTracks.find((t) => t.trackType === "A2_MUSIC_SFX");
    if (!v1) {
      v1 = await tx.timelineTrack.create({
        data: { videoId, trackType: "V1_MAIN_VIDEO", name: "V1 Video / Plate", order: 1 },
      });
    }
    if (!a1) {
      a1 = await tx.timelineTrack.create({
        data: { videoId, trackType: "A1_DIALOGUE", name: "A1 Voice / Dialogue", order: 2 },
      });
    }
    if (!a2) {
      a2 = await tx.timelineTrack.create({
        data: { videoId, trackType: "A2_MUSIC_SFX", name: "A2 Music & Foley", order: 3 },
      });
    }

    if (clear) {
      await tx.timelineClip.deleteMany({ where: { trackId: { in: [v1.id, a1.id, a2.id] } } });
    }

    let cursor = clear ? 0 : computeTimelineDuration(await tx.timelineClip.findMany({ where: { trackId: { in: [v1.id, a1.id, a2.id] } } }));
    let placed = 0;
    for (const beat of video.beats) {
      // Which takes play, for how long and how loud is decided by the shared plan (lib/beat-visual),
      // the same one Preview Beat and the Theater play from. Nothing here re-derives those rules.
      const plan = planBeat(beat);

      if (plan.visual) {
        await tx.timelineClip.create({
          data: {
            trackId: v1.id,
            assetId: plan.visual.assetId,
            name: beat.title ?? `Beat ${beat.order}`,
            startTime: cursor,
            duration: plan.visualDuration,
            inPoint: plan.visualInPoint,
            outPoint: plan.visualInPoint + plan.visualDuration,
            volume: plan.visualGain,
          },
        });
        placed++;
      }

      for (const stem of plan.stems) {
        await tx.timelineClip.create({
          data: {
            trackId: stem.track === "A1_DIALOGUE" ? a1.id : a2.id,
            assetId: stem.take.assetId,
            name: `${beat.title ?? `Beat ${beat.order}`} ${stem.take.label ?? "Audio"}`,
            startTime: cursor,
            duration: stem.duration,
            inPoint: stem.inPoint,
            outPoint: stem.inPoint + stem.duration,
            volume: stem.gain,
          },
        });
        placed++;
      }

      cursor += plan.beatDuration;
    }

    const tracks = await tx.timelineTrack.findMany({
      where: { videoId },
      orderBy: { order: "asc" },
      include: { clips: { orderBy: { startTime: "asc" }, include: { asset: true } } },
    });
    return {
      videoId,
      tracks: tracks.map((t) => ({
        ...t,
        clips: t.clips.map((c) => ({ ...c, asset: serializeAsset(c.asset, { withWaveform: true }) })),
      })),
      duration: cursor,
      placed,
    };
  });
}
