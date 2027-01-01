import { prisma } from "@/server/db";
import { badRequest, notFound } from "@/server/http";
import type { Actor } from "@/server/auth/actor";
import { emitEvent } from "@/server/services/events";
import { ensureStorage, removeQuietly, resolveUploadPath, storagePath, UPLOADS_PREFIX, urlFor } from "@/server/media/storage";
import { ffmpeg, makeThumbnail, measureLoudness, probeMedia, streamDurations } from "@/server/media/ffmpeg";
import { buildFfmpegArgs, computeTimelineDuration, type AssemblyClip, type ClipKind, type TrackKind } from "@/server/assembly/graph";
import { aspectDimensions } from "@/lib/format";
import { timelineFingerprint } from "@/lib/timeline-fingerprint";

export type AssemblyType = "preview_proxy" | "master_export";

export interface AssemblyQA {
  videoDuration: number | null;
  audioDuration: number | null;
  syncDeltaFrames: number | null;
  syncOk: boolean;
  integratedLoudness: number | null;
  truePeak: number | null;
  loudnessOk: boolean | null;
  width: number;
  height: number;
  aspectRatio: string;
  fps: number;
  /** Fingerprint of the timeline this job rendered; the editor compares it with the current timeline. */
  timelineFingerprint?: string;
  /** True when the render was made outside the assembly engine and attached from the library. */
  external?: boolean;
  sourceAssetId?: string;
  note?: string;
}

// Single in-process worker: renders run one at a time so a 23-video loop never saturates the box.
let queue: Promise<void> = Promise.resolve();
const globalQueue = globalThis as unknown as { __snnAssemblyQueue?: Promise<void> };
if (globalQueue.__snnAssemblyQueue) queue = globalQueue.__snnAssemblyQueue;

function enqueue(fn: () => Promise<void>) {
  queue = queue.then(async () => {
    try {
      await fn();
    } catch (err) {
      console.error("[assembly] worker queue job error:", err);
    }
  });
  globalQueue.__snnAssemblyQueue = queue;
}

export async function createAssembly(videoId: string, type: AssemblyType, actor: Actor) {
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    include: { timelineTracks: { include: { clips: true } } },
  });
  if (!video) throw notFound("Video");
  const clipCount = video.timelineTracks.reduce((n, t) => n + t.clips.length, 0);
  if (clipCount === 0) throw badRequest("Timeline is empty. Place clips (or lay out beats) before assembling.");

  const job = await prisma.assemblyJob.create({
    data: { videoId, type, status: "queued", requestedBy: actor.id },
  });
  enqueue(() => runAssembly(job.id, actor));
  return job;
}

export async function getAssembly(id: string) {
  const job = await prisma.assemblyJob.findUnique({ where: { id } });
  if (!job) throw notFound("Assembly job");
  return serializeJob(job);
}

export async function listAssemblies(videoId: string) {
  const jobs = await prisma.assemblyJob.findMany({ where: { videoId }, orderBy: { createdAt: "desc" }, take: 50 });
  return jobs.map(serializeJob);
}

/**
 * Attach an asset that is already in the library as a finished render of this video. Covers cuts
 * made outside the assembly engine (captioned masters, hand edits) so the deliverable still lives
 * on the video, next to the engine's own renders. The file is measured the same way an export is.
 */
export async function importAssembly(videoId: string, body: { assetId: string; type: AssemblyType; note?: string }, actor: Actor) {
  const video = await prisma.video.findUnique({ where: { id: videoId } });
  if (!video) throw notFound("Video");
  const asset = await prisma.asset.findUnique({ where: { id: body.assetId } });
  if (!asset) throw notFound("Asset");
  if (asset.mediaType !== "video") throw badRequest("Only a video asset can be attached as a render");
  const abs = resolveUploadPath(asset.fileUrl);
  if (!abs) throw badRequest("The asset's media file is not available on this server");

  const fps = video.fps || 30;
  const durations = await streamDurations(abs);
  const delta = durations.video != null && durations.audio != null ? Math.abs(durations.video - durations.audio) : null;
  const syncDeltaFrames = delta != null ? Math.round(delta * fps * 100) / 100 : null;
  let integratedLoudness: number | null = null;
  let truePeak: number | null = null;
  if (body.type === "master_export") {
    const l = await measureLoudness(abs);
    integratedLoudness = l.integrated;
    truePeak = l.truePeak;
  }
  const fallback = aspectDimensions(video.aspectRatio, body.type === "master_export" ? "master" : "preview");
  const qa: AssemblyQA = {
    videoDuration: durations.video,
    audioDuration: durations.audio,
    syncDeltaFrames,
    syncOk: syncDeltaFrames == null ? true : syncDeltaFrames <= 1.5,
    integratedLoudness,
    truePeak,
    loudnessOk: integratedLoudness == null ? null : integratedLoudness <= -13 && integratedLoudness >= -17,
    width: asset.width ?? fallback.width,
    height: asset.height ?? fallback.height,
    aspectRatio: video.aspectRatio,
    fps,
    external: true,
    sourceAssetId: asset.id,
    note: body.note,
  };

  const now = new Date();
  const job = await prisma.assemblyJob.create({
    data: {
      videoId,
      type: body.type,
      status: "completed",
      progress: 100,
      outputUrl: asset.fileUrl,
      posterUrl: asset.thumbnailUrl,
      requestedBy: actor.id,
      startedAt: now,
      completedAt: now,
      qaJson: JSON.stringify(qa),
    },
  });
  if (body.type === "master_export") {
    await prisma.video.update({ where: { id: video.id }, data: { status: "rendered" } });
  }
  await emitEvent({
    projectId: video.projectId,
    videoId: video.id,
    eventType: "assembly_ready",
    actor,
    message: `${actor.name} attached "${asset.name}" as the ${body.type === "master_export" ? "master export" : "preview"} of "${video.title}"`,
    payload: { assemblyId: job.id, type: body.type, outputUrl: asset.fileUrl, qa },
  });
  return serializeJob(job);
}

/**
 * Remove a render from a video. Files the engine wrote under renders/ are deleted with the row;
 * an attached library asset is left alone (it is still an asset). A running job cannot be removed.
 */
export async function deleteAssembly(id: string) {
  const job = await prisma.assemblyJob.findUnique({ where: { id } });
  if (!job) throw notFound("Assembly job");
  if (job.status === "queued" || job.status === "processing") {
    throw badRequest("This render is still running. Wait for it to finish before removing it.");
  }
  await prisma.assemblyJob.delete({ where: { id } });
  for (const url of [job.outputUrl, job.posterUrl]) {
    if (!url || !url.startsWith(`${UPLOADS_PREFIX}renders/`)) continue;
    const stillUsed = await prisma.assemblyJob.count({ where: { OR: [{ outputUrl: url }, { posterUrl: url }] } });
    if (stillUsed === 0) await removeQuietly(resolveUploadPath(url));
  }
  return { ok: true };
}

type Job = Awaited<ReturnType<typeof prisma.assemblyJob.create>>;

export function serializeJob(job: Job) {
  let qa: AssemblyQA | null = null;
  if (job.qaJson && typeof job.qaJson === "string" && job.qaJson.trim().length > 0) {
    try {
      qa = JSON.parse(job.qaJson) as AssemblyQA;
    } catch {
      qa = null;
    }
  }
  return { ...job, qa };
}

async function runAssembly(jobId: string, actor: Actor) {
  const job = await prisma.assemblyJob.findUnique({ where: { id: jobId } });
  if (!job || job.status !== "queued") return;
  await prisma.assemblyJob.update({ where: { id: jobId }, data: { status: "processing", startedAt: new Date(), progress: 0 } });

  const video = await prisma.video.findUnique({
    where: { id: job.videoId },
    include: { timelineTracks: { include: { clips: { include: { asset: true } } } } },
  });
  if (!video) return;

  try {
    await ensureStorage();
    const quality = job.type === "master_export" ? "master" : "preview";
    const { width, height } = aspectDimensions(video.aspectRatio, quality);
    const fps = video.fps || 30;

    const probeCache = new Map<string, boolean>();
    const clips: AssemblyClip[] = [];
    for (const track of video.timelineTracks) {
      for (const clip of track.clips) {
        const abs = resolveUploadPath(clip.asset.fileUrl);
        if (!abs) throw new Error(`Asset ${clip.asset.name} has an invalid storage path`);
        const kind: ClipKind = clip.asset.mediaType === "image" ? "image" : clip.asset.mediaType === "audio" ? "audio" : "video";
        let hasAudio = kind === "audio";
        if (kind === "video") {
          if (!probeCache.has(abs)) {
            const p = await probeMedia(abs);
            probeCache.set(abs, p.hasAudio);
          }
          hasAudio = probeCache.get(abs) ?? false;
        }
        clips.push({
          path: abs,
          kind,
          hasAudio,
          trackType: track.trackType as TrackKind,
          startTime: clip.startTime,
          duration: clip.duration,
          inPoint: clip.inPoint,
          outPoint: clip.outPoint,
          volume: clip.volume,
          opacity: clip.opacity,
          trackVolume: track.volume,
          trackMuted: track.muted,
        });
      }
    }
    const duration = computeTimelineDuration(clips, 0);
    if (duration <= 0) throw new Error("Timeline has no duration");

    const outName = `${video.id}-${job.type}-${job.id}.mp4`;
    const outPath = storagePath("renders", outName);
    const args = buildFfmpegArgs({ width, height, fps, duration, clips }, { quality, outputPath: outPath });

    let lastWrite = 0;
    await ffmpeg(args, {
      onProgress: (sec) => {
        const now = Date.now();
        if (now - lastWrite < 750) return;
        lastWrite = now;
        const pct = Math.max(0, Math.min(99, (sec / duration) * 100));
        void prisma.assemblyJob.update({ where: { id: jobId }, data: { progress: Math.round(pct * 10) / 10 } }).catch(() => {});
      },
    });

    // --- Export QA ---------------------------------------------------------
    const durations = await streamDurations(outPath);
    const delta = durations.video != null && durations.audio != null ? Math.abs(durations.video - durations.audio) : null;
    const syncDeltaFrames = delta != null ? Math.round(delta * fps * 100) / 100 : null;
    let integratedLoudness: number | null = null;
    let truePeak: number | null = null;
    if (quality === "master") {
      const l = await measureLoudness(outPath);
      integratedLoudness = l.integrated;
      truePeak = l.truePeak;
    }
    const qa: AssemblyQA = {
      videoDuration: durations.video,
      audioDuration: durations.audio,
      syncDeltaFrames,
      syncOk: syncDeltaFrames == null ? true : syncDeltaFrames <= 1.5,
      integratedLoudness,
      truePeak,
      loudnessOk:
        integratedLoudness == null ? null : integratedLoudness <= -13 && integratedLoudness >= -17,
      width,
      height,
      aspectRatio: video.aspectRatio,
      fps,
      timelineFingerprint: timelineFingerprint(video.timelineTracks),
    };

    const outputUrl = urlFor("renders", outName);
    let posterUrl: string | null = null;
    try {
      const posterName = outName.replace(/\.mp4$/, ".jpg");
      await makeThumbnail(outPath, storagePath("renders", posterName), duration);
      posterUrl = urlFor("renders", posterName);
    } catch (err) {
      console.warn(`[assembly] poster failed for ${jobId}: ${(err as Error).message}`);
    }
    await prisma.assemblyJob.update({
      where: { id: jobId },
      data: { status: "completed", progress: 100, outputUrl, posterUrl, completedAt: new Date(), qaJson: JSON.stringify(qa) },
    });
    if (job.type === "master_export") {
      await prisma.video.update({ where: { id: video.id }, data: { status: "rendered" } });
    }
    await emitEvent({
      projectId: video.projectId,
      videoId: video.id,
      eventType: "assembly_ready",
      actor,
      message: `${job.type === "master_export" ? "Master export" : "Preview proxy"} ready for "${video.title}"`,
      payload: { assemblyId: jobId, type: job.type, outputUrl, qa },
    });
  } catch (err) {
    const message = (err as Error).message ?? String(err);
    console.error(`[assembly] job ${jobId} failed:`, message);
    try {
      await prisma.assemblyJob.update({
        where: { id: jobId },
        data: { status: "failed", errorMsg: message.slice(0, 4000), completedAt: new Date() },
      });
      if (video) {
        await emitEvent({
          projectId: video.projectId,
          videoId: video.id,
          eventType: "assembly_failed",
          actor,
          message: `Assembly failed for "${video.title}": ${message.slice(0, 200)}`,
          payload: { assemblyId: jobId, type: job.type },
        });
      }
    } catch (dbErr) {
      console.error(`[assembly] failed to record failure state for job ${jobId}:`, dbErr);
    }
  }
}
