import fs from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable, Transform } from "node:stream";
import type { Asset, Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { badRequest, notFound } from "@/server/http";
import type { Actor } from "@/server/auth/actor";
import { emitEvent } from "@/server/services/events";
import {
  ensureStorage,
  isPathAllowedForImport,
  removeQuietly,
  resolveUploadPath,
  storagePath,
  uniqueName,
  urlFor,
} from "@/server/media/storage";
import { makeThumbnail, makeVideoProxy, makeWaveformPeaks, probeMedia } from "@/server/media/ffmpeg";
import { mediaTypeFromMime, mimeFromName } from "@/server/media/range";
import { normalizeTagList, parseTags, serializeTags } from "@/lib/tags";
import type { z } from "zod";
import type { AssetIngestMetaSchema, AssetQuerySchema, AssetUpdateSchema } from "@/server/schemas";

export type SerializedAsset = Omit<Asset, "tags" | "waveformJson"> & {
  tags: string[];
  waveform: number[] | null;
  hasWaveform: boolean;
  project?: { id: string; title: string; slug: string } | null;
};

export function serializeAsset(
  a: (Asset & { project?: { id: string; title: string; slug: string } | null }) | null | undefined,
  opts: { withWaveform?: boolean; allWaveforms?: boolean } = {},
): SerializedAsset {
  if (!a) return null as unknown as SerializedAsset;
  const { tags, waveformJson, ...rest } = a;
  let waveform: number[] | null = null;
  if (
    opts.withWaveform &&
    waveformJson &&
    typeof waveformJson === "string" &&
    waveformJson.trim().length > 0 &&
    (opts.allWaveforms || a.mediaType === "audio")
  ) {
    try {
      waveform = JSON.parse(waveformJson) as number[];
    } catch {
      waveform = null;
    }
  }
  return { ...rest, tags: parseTags(tags), waveform, hasWaveform: Boolean(waveformJson), project: a.project ?? null };
}

// ---------------------------------------------------------------------------
// Ingest
// ---------------------------------------------------------------------------

export interface IncomingFile {
  name: string;
  mimeType?: string | null;
  stream: ReadableStream<Uint8Array> | Readable;
}

interface StagedFile {
  tmpPath: string;
  hash: string;
  size: number;
  originalName: string;
  mimeType: string;
}

function hashingSink(dest: string) {
  const hash = createHash("sha256");
  let size = 0;
  const tap = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      hash.update(chunk);
      size += chunk.length;
      cb(null, chunk);
    },
  });
  return {
    tap,
    out: createWriteStream(dest),
    result: () => ({ hash: hash.digest("hex"), size }),
  };
}

async function stageStream(file: IncomingFile): Promise<StagedFile> {
  await ensureStorage();
  const tmpPath = storagePath("tmp", uniqueName(file.name || "upload.bin"));
  const sink = hashingSink(tmpPath);
  const source = file.stream instanceof Readable ? file.stream : Readable.fromWeb(file.stream as import("node:stream/web").ReadableStream);
  await pipeline(source, sink.tap, sink.out);
  const { hash, size } = sink.result();
  if (size === 0) {
    await removeQuietly(tmpPath);
    throw badRequest("Uploaded file is empty");
  }
  const mimeType = file.mimeType && file.mimeType !== "application/octet-stream" ? file.mimeType : mimeFromName(file.name);
  return { tmpPath, hash, size, originalName: file.name, mimeType };
}

async function stageLocalPath(sourcePath: string): Promise<StagedFile> {
  if (!isPathAllowedForImport(sourcePath)) {
    throw badRequest("sourcePath is outside IMPORT_ALLOWED_ROOTS");
  }
  const stat = await fs.stat(sourcePath).catch(() => null);
  if (!stat || !stat.isFile()) throw badRequest("sourcePath does not exist or is not a file");
  const { createReadStream } = await import("node:fs");
  return stageStream({ name: path.basename(sourcePath), mimeType: mimeFromName(sourcePath), stream: createReadStream(sourcePath) });
}

async function stageUrl(sourceUrl: string): Promise<StagedFile> {
  const res = await fetch(sourceUrl, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok || !res.body) throw badRequest(`Could not download sourceUrl (${res.status})`);
  const name = decodeURIComponent(new URL(sourceUrl).pathname.split("/").pop() || "download.bin");
  return stageStream({ name, mimeType: res.headers.get("content-type"), stream: res.body });
}

export interface IngestResult {
  asset: SerializedAsset;
  deduplicated: boolean;
}

export async function ingestAsset(
  meta: z.infer<typeof AssetIngestMetaSchema>,
  file: IncomingFile | null,
  actor: Actor,
): Promise<IngestResult> {
  let staged: StagedFile;
  if (file) staged = await stageStream(file);
  else if (meta.sourcePath) staged = await stageLocalPath(meta.sourcePath);
  else if (meta.sourceUrl) staged = await stageUrl(meta.sourceUrl);
  else throw badRequest("Provide a multipart `file`, or `sourcePath` / `sourceUrl` in a JSON body");

  if (meta.folderId) {
    const folder = await prisma.folder.findUnique({ where: { id: meta.folderId } });
    if (!folder) {
      await removeQuietly(staged.tmpPath);
      throw notFound("Folder");
    }
    if (meta.projectId === undefined) meta.projectId = folder.projectId;
  }
  if (meta.projectId) {
    const project = await prisma.project.findUnique({ where: { id: meta.projectId }, select: { id: true } });
    if (!project) {
      await removeQuietly(staged.tmpPath);
      throw notFound("Project");
    }
  }

  const projectId = meta.projectId ?? null;
  const folderId = meta.folderId ?? null;
  const tags = serializeTags(meta.tags);
  const inputAssetIdsStr = meta.inputAssetIds
    ? typeof meta.inputAssetIds === "string"
      ? meta.inputAssetIds
      : JSON.stringify(meta.inputAssetIds)
    : null;
  const paramsJsonStr = meta.paramsJson
    ? typeof meta.paramsJson === "string"
      ? meta.paramsJson
      : JSON.stringify(meta.paramsJson)
    : null;

  // --- SHA-256 deduplication -------------------------------------------------
  const existing = await prisma.asset.findFirst({ where: { hash: staged.hash, isArchived: false }, orderBy: { createdAt: "asc" } });
  if (existing) {
    await removeQuietly(staged.tmpPath);
    if (existing.projectId === projectId && existing.folderId === folderId) {
      // Same scope: merge tags and return the existing record.
      const merged = serializeTags([...parseTags(existing.tags), ...(meta.tags ?? [])]);
      const updated = merged !== existing.tags ? await prisma.asset.update({ where: { id: existing.id }, data: { tags: merged } }) : existing;
      return { asset: serializeAsset(updated, { withWaveform: true }), deduplicated: true };
    }
    // Different scope: new catalog entry referencing the same stored bytes.
    const ref = await prisma.asset.create({
      data: {
        projectId,
        folderId,
        name: meta.name ?? staged.originalName,
        mediaType: meta.mediaType ?? existing.mediaType,
        tags,
        fileUrl: existing.fileUrl,
        proxyUrl: existing.proxyUrl,
        thumbnailUrl: existing.thumbnailUrl,
        mimeType: existing.mimeType,
        fileSize: existing.fileSize,
        duration: existing.duration,
        width: existing.width,
        height: existing.height,
        waveformJson: existing.waveformJson,
        hash: existing.hash,
        uploadedBy: actor.id,
        notes: meta.notes ?? null,
        sourceType: meta.sourceType ?? existing.sourceType ?? (meta.generatorModel ? "generated" : "uploaded"),
        generatorModel: meta.generatorModel ?? existing.generatorModel ?? null,
        prompt: meta.prompt ?? existing.prompt ?? null,
        negativePrompt: meta.negativePrompt ?? existing.negativePrompt ?? null,
        seed: meta.seed ?? existing.seed ?? null,
        inputAssetIds: inputAssetIdsStr ?? existing.inputAssetIds ?? null,
        paramsJson: paramsJsonStr ?? existing.paramsJson ?? null,
      },
    });
    return { asset: serializeAsset(ref, { withWaveform: true }), deduplicated: true };
  }

  // --- New media -------------------------------------------------------------
  let probe;
  try {
    probe = await probeMedia(staged.tmpPath);
  } catch (err) {
    await removeQuietly(staged.tmpPath);
    throw badRequest(`File is not a readable media file: ${(err as Error).message}`);
  }
  const mediaType =
    meta.mediaType ??
    mediaTypeFromMime(staged.mimeType) ??
    (probe.isImage ? "image" : probe.hasVideo ? "video" : probe.hasAudio ? "audio" : null);
  if (!mediaType) {
    await removeQuietly(staged.tmpPath);
    throw badRequest("Could not determine media type (video, audio or image)");
  }

  const finalName = uniqueName(staged.originalName);
  const finalPath = storagePath("media", finalName);
  await fs.rename(staged.tmpPath, finalPath);

  const asset = await prisma.asset.create({
    data: {
      projectId,
      folderId,
      name: meta.name ?? staged.originalName,
      mediaType,
      tags,
      fileUrl: urlFor("media", finalName),
      mimeType: staged.mimeType,
      fileSize: staged.size,
      duration: probe.duration,
      width: probe.width,
      height: probe.height,
      hash: staged.hash,
      uploadedBy: actor.id,
      notes: meta.notes ?? null,
      sourceType: meta.sourceType ?? (meta.generatorModel ? "generated" : "uploaded"),
      generatorModel: meta.generatorModel ?? null,
      prompt: meta.prompt ?? null,
      negativePrompt: meta.negativePrompt ?? null,
      seed: meta.seed ?? null,
      inputAssetIds: inputAssetIdsStr,
      paramsJson: paramsJsonStr,
    },
  });

  void postProcessAsset(asset.id, finalPath, mediaType, probe.hasAudio).catch((err) =>
    console.error(`[assets] post-processing failed for ${asset.id}`, err),
  );

  if (projectId) {
    await emitEvent({
      projectId,
      eventType: "asset_ingested",
      actor,
      message: `${actor.name} added ${mediaType} "${asset.name}"`,
      payload: { assetId: asset.id, tags: parseTags(tags) },
    });
  }
  return { asset: serializeAsset(asset, { withWaveform: true }), deduplicated: false };
}

/** Generate the 720p proxy and waveform peaks after upload. Runs detached from the request. */
export async function postProcessAsset(assetId: string, absPath: string, mediaType: string, hasAudio: boolean) {
  const updates: Prisma.AssetUpdateInput = {};
  if (mediaType === "video" || mediaType === "image") {
    const base = path.parse(absPath).name;
    const thumbName = `${base}-thumb.jpg`;
    try {
      const row = mediaType === "video" ? await prisma.asset.findUnique({ where: { id: assetId }, select: { duration: true } }) : null;
      await makeThumbnail(absPath, storagePath("proxies", thumbName), row?.duration ?? null);
      updates.thumbnailUrl = urlFor("proxies", thumbName);
      // Publish the thumbnail first so cards get a poster while the proxy is still encoding.
      await prisma.asset.update({ where: { id: assetId }, data: { thumbnailUrl: updates.thumbnailUrl } });
    } catch (err) {
      console.warn(`[assets] thumbnail failed for ${assetId}: ${(err as Error).message}`);
    }
    if (mediaType === "video") {
      const proxyName = `${base}-proxy.mp4`;
      const proxyPath = storagePath("proxies", proxyName);
      await makeVideoProxy(absPath, proxyPath, hasAudio);
      updates.proxyUrl = urlFor("proxies", proxyName);
    }
  }
  if ((mediaType === "video" && hasAudio) || mediaType === "audio") {
    const peaks = await makeWaveformPeaks(absPath, 400);
    updates.waveformJson = JSON.stringify(peaks);
  }
  if (Object.keys(updates).length) {
    await prisma.asset.update({ where: { id: assetId }, data: updates });
    // Share derived data with other catalog entries pointing at the same bytes.
    const self = await prisma.asset.findUnique({ where: { id: assetId }, select: { fileUrl: true } });
    if (self) {
      await prisma.asset.updateMany({ where: { fileUrl: self.fileUrl, id: { not: assetId } }, data: updates });
    }
  }
}

// ---------------------------------------------------------------------------
// Query & update
// ---------------------------------------------------------------------------

export async function listAssets(q: z.infer<typeof AssetQuerySchema>) {
  const where: Prisma.AssetWhereInput = {};
  if (q.scope === "all") {
    // All Studio Media: queries all assets across all projects and shared library
  } else if (q.scope === "shared" || q.isGlobal === "true") {
    where.projectId = null;
  } else if (q.scope === "project" && q.projectId) {
    where.projectId = q.projectId;
  } else if (q.projectId) {
    where.projectId = q.projectId;
  }
  if (q.folderId) where.folderId = q.folderId === "root" ? null : q.folderId;
  if (q.mediaType && q.mediaType !== "all") where.mediaType = q.mediaType;
  if (q.includeArchived !== "true") where.isArchived = false;
  if (q.hash) where.hash = q.hash.toLowerCase();
  if (q.sourceType) where.sourceType = q.sourceType;
  const tags = normalizeTagList(q.tags);
  const and: Prisma.AssetWhereInput[] = tags.map((t) => ({ tags: { contains: `"${t}"` } }));
  if (q.q) {
    const needle = q.q.trim();
    and.push({ OR: [{ name: { contains: needle } }, { notes: { contains: needle } }, { tags: { contains: needle.toLowerCase() } }] });
  }
  if (and.length) where.AND = and;

  const [items, total] = await Promise.all([
    prisma.asset.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: q.limit ?? 200,
      skip: q.offset ?? 0,
      include: { project: { select: { id: true, title: true, slug: true } } },
    }),
    prisma.asset.count({ where }),
  ]);
  return { items: items.map((a) => serializeAsset(a, { withWaveform: true })), total };
}

export async function getAssetWithUsage(id: string) {
  const asset = await prisma.asset.findUnique({
    where: { id },
    include: {
      takes: { include: { beat: { include: { video: { select: { id: true, title: true, projectId: true } } } } } },
      clips: { include: { track: { include: { video: { select: { id: true, title: true, projectId: true } } } } } },
      folder: { select: { id: true, name: true } },
      project: { select: { id: true, title: true, slug: true } },
    },
  });
  if (!asset) throw notFound("Asset");
  const videos = new Map<string, { id: string; title: string; projectId: string; viaTakes: number; viaClips: number }>();
  for (const t of asset.takes) {
    const v = t.beat.video;
    const e = videos.get(v.id) ?? { ...v, viaTakes: 0, viaClips: 0 };
    e.viaTakes++;
    videos.set(v.id, e);
  }
  for (const c of asset.clips) {
    const v = c.track.video;
    const e = videos.get(v.id) ?? { ...v, viaTakes: 0, viaClips: 0 };
    e.viaClips++;
    videos.set(v.id, e);
  }
  const { takes, clips, ...rest } = asset;
  return {
    ...serializeAsset(rest, { withWaveform: true, allWaveforms: true }),
    folder: asset.folder,
    project: asset.project,
    usage: { videoCount: videos.size, takeCount: takes.length, clipCount: clips.length, videos: Array.from(videos.values()) },
  };
}

export async function updateAsset(id: string, body: z.infer<typeof AssetUpdateSchema>) {
  const data: Prisma.AssetUncheckedUpdateInput = {};
  if (body.name !== undefined) data.name = body.name;
  if (body.tags !== undefined) data.tags = serializeTags(body.tags);
  if (body.folderId !== undefined) data.folderId = body.folderId;
  if (body.projectId !== undefined) data.projectId = body.projectId;
  if (body.notes !== undefined) data.notes = body.notes;
  if (body.isArchived !== undefined) data.isArchived = body.isArchived;
  if (body.mediaType !== undefined) data.mediaType = body.mediaType;
  if (body.sourceType !== undefined) data.sourceType = body.sourceType;
  if (body.generatorModel !== undefined) data.generatorModel = body.generatorModel;
  if (body.prompt !== undefined) data.prompt = body.prompt;
  if (body.negativePrompt !== undefined) data.negativePrompt = body.negativePrompt;
  if (body.seed !== undefined) data.seed = body.seed;
  if (body.inputAssetIds !== undefined) {
    data.inputAssetIds = body.inputAssetIds
      ? typeof body.inputAssetIds === "string"
        ? body.inputAssetIds
        : JSON.stringify(body.inputAssetIds)
      : null;
  }
  if (body.paramsJson !== undefined) {
    data.paramsJson = body.paramsJson
      ? typeof body.paramsJson === "string"
        ? body.paramsJson
        : JSON.stringify(body.paramsJson)
      : null;
  }
  const asset = await prisma.asset.update({ where: { id }, data });
  return serializeAsset(asset, { withWaveform: true });
}

export async function replaceAssetFile(id: string, file: IncomingFile) {
  const existing = await prisma.asset.findUnique({ where: { id } });
  if (!existing) throw notFound("Asset");
  const staged = await stageStream(file);
  let probe;
  try {
    probe = await probeMedia(staged.tmpPath);
  } catch (err) {
    await removeQuietly(staged.tmpPath);
    throw badRequest(`File is not a readable media file: ${(err as Error).message}`);
  }
  const finalName = uniqueName(staged.originalName);
  const finalPath = storagePath("media", finalName);
  await fs.rename(staged.tmpPath, finalPath);

  const asset = await prisma.asset.update({
    where: { id },
    data: {
      fileUrl: urlFor("media", finalName),
      proxyUrl: null,
      thumbnailUrl: null,
      waveformJson: null,
      mimeType: staged.mimeType,
      fileSize: staged.size,
      duration: probe.duration,
      width: probe.width,
      height: probe.height,
      hash: staged.hash,
    },
  });
  await removeUnreferencedFiles(existing.fileUrl, existing.proxyUrl);
  void postProcessAsset(asset.id, finalPath, asset.mediaType, probe.hasAudio).catch((err) =>
    console.error(`[assets] post-processing failed for ${asset.id}`, err),
  );
  return serializeAsset(asset, { withWaveform: true });
}

export async function removeUnreferencedFiles(fileUrl: string, proxyUrl: string | null) {
  const stillUsed = await prisma.asset.count({ where: { fileUrl } });
  if (stillUsed > 0) return;
  await removeQuietly(resolveUploadPath(fileUrl));
  if (proxyUrl) await removeQuietly(resolveUploadPath(proxyUrl));
}

export async function deleteAsset(id: string, hard: boolean) {
  const asset = await prisma.asset.findUnique({ where: { id } });
  if (!asset) throw notFound("Asset");
  if (!hard) {
    const updated = await prisma.asset.update({ where: { id }, data: { isArchived: true } });
    return { ok: true, archived: true, asset: serializeAsset(updated) };
  }
  await prisma.asset.delete({ where: { id } });
  await removeUnreferencedFiles(asset.fileUrl, asset.proxyUrl);
  return { ok: true, archived: false, deleted: true };
}
