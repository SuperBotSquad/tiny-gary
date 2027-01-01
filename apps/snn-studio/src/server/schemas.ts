import { z } from "zod";

export const TagsSchema = z.array(z.string().min(1).max(64)).max(64);
export const MediaTypeSchema = z.enum(["video", "audio", "image"]);
export const AspectRatioSchema = z.enum(["16:9", "9:16", "1:1"]);
export const TrackTypeSchema = z.string().min(1).max(64);
export const AssemblyTypeSchema = z.enum(["preview_proxy", "master_export"]);
export const RatingSchema = z.enum(["winner", "neutral", "needs_work", "needs_review"]);

const cuid = z.string().min(1).max(64);

// --- Projects & Videos ------------------------------------------------------

export const ProjectCreateSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  slug: z.string().min(1).max(120).regex(/^[a-z0-9-]+$/i).optional(),
  status: z.enum(["active", "done", "completed", "archived", "dead"]).optional(),
  tags: TagsSchema.optional(),
});

export const ProjectUpdateSchema = ProjectCreateSchema.partial();

export const VideoCreateSchema = z.object({
  title: z.string().min(1).max(200),
  aspectRatio: AspectRatioSchema.optional(),
  targetDuration: z.number().positive().max(36000).optional(),
  fps: z.number().positive().max(120).optional(),
  status: z.string().min(1).max(40).optional(),
  slug: z.string().max(120).optional(),
});

export const VideoUpdateSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  aspectRatio: AspectRatioSchema.optional(),
  targetDuration: z.number().positive().max(36000).nullable().optional(),
  fps: z.number().positive().max(120).optional(),
  status: z.string().min(1).max(40).optional(),
  order: z.number().int().min(0).optional(),
  slug: z.string().max(120).nullable().optional(),
  projectId: cuid.optional(),
});

export const VideoCloneSchema = z.object({
  title: z.string().min(1).max(200).optional(),
});

export const ImportScriptSchema = z.object({
  rawText: z.string().min(1).max(200000),
  /** Replace existing beats (default: append after the last beat). */
  replace: z.boolean().optional(),
  defaultDuration: z.number().positive().max(600).optional(),
  character: z.string().max(80).optional(),
});

// --- Folders & Assets -------------------------------------------------------

export const FolderCreateSchema = z.object({
  name: z.string().min(1).max(120),
  parentId: cuid.nullable().optional(),
  projectId: cuid.nullable().optional(),
});

export const FolderUpdateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  parentId: cuid.nullable().optional(),
});

export const FolderQuerySchema = z.object({
  projectId: z.string().optional(),
  isGlobal: z.enum(["true", "false"]).optional(),
  scope: z.enum(["all", "project", "global", "shared"]).optional(),
});

/**
 * How the media came to exist. `edited` is media derived from other assets with a non-generative
 * tool (FFmpeg trim, flip, mix, colour pass...): record the tool in `generatorModel`, the sources in
 * `inputAssetIds` and the exact operations in `paramsJson`.
 */
export const SourceTypeSchema = z.enum(["uploaded", "generated", "stock", "edited"]);

export const AssetIngestMetaSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  mediaType: MediaTypeSchema.optional(),
  folderId: cuid.nullable().optional(),
  projectId: cuid.nullable().optional(),
  tags: TagsSchema.optional(),
  notes: z.string().max(5000).optional(),
  sourceType: SourceTypeSchema.optional(),
  generatorModel: z.string().max(120).optional(),
  prompt: z.string().max(10000).optional(),
  negativePrompt: z.string().max(5000).optional(),
  seed: z.string().max(120).optional(),
  inputAssetIds: z.union([z.string(), z.array(z.string())]).optional(),
  paramsJson: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
  /** Server-side import of a file already on disk (must be inside IMPORT_ALLOWED_ROOTS). */
  sourcePath: z.string().min(1).max(2048).optional(),
  /** Server-side import by HTTP(S) URL. */
  sourceUrl: z.string().url().optional(),
});

export const AssetUpdateSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  tags: TagsSchema.optional(),
  folderId: cuid.nullable().optional(),
  projectId: cuid.nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
  isArchived: z.boolean().optional(),
  mediaType: MediaTypeSchema.optional(),
  sourceType: SourceTypeSchema.optional(),
  generatorModel: z.string().max(120).nullable().optional(),
  prompt: z.string().max(10000).nullable().optional(),
  negativePrompt: z.string().max(5000).nullable().optional(),
  seed: z.string().max(120).nullable().optional(),
  inputAssetIds: z.union([z.string(), z.array(z.string())]).nullable().optional(),
  paramsJson: z.union([z.string(), z.record(z.string(), z.unknown())]).nullable().optional(),
});

export const AssetQuerySchema = z.object({
  projectId: z.string().optional(),
  folderId: z.string().optional(),
  mediaType: z.string().optional(),
  tags: z.union([z.string(), z.array(z.string())]).optional(),
  isGlobal: z.enum(["true", "false"]).optional(),
  scope: z.enum(["all", "project", "global", "shared"]).optional(),
  includeArchived: z.enum(["true", "false"]).optional(),
  q: z.string().max(200).optional(),
  /** Exact SHA-256 of the file bytes: answers "is this file already in the Studio?" without uploading it. */
  hash: z.string().regex(/^[0-9a-fA-F]{64}$/).optional(),
  sourceType: SourceTypeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

// --- Beats & Takes ----------------------------------------------------------

export const BeatCreateSchema = z.object({
  order: z.number().int().min(1).optional(),
  title: z.string().max(200).optional(),
  scriptText: z.string().max(20000).optional(),
  character: z.string().max(80).optional(),
  duration: z.number().positive().max(3600).optional(),
  status: z.string().min(1).max(40).optional(),
  notes: z.string().max(5000).optional(),
  directorNotes: z.string().max(5000).optional(),
});

export const BeatUpdateSchema = z.object({
  /** Move the beat (with its takes and comments) to another video. `order` is then its position there; omitted = the end. */
  videoId: cuid.optional(),
  order: z.number().int().min(1).optional(),
  title: z.string().max(200).nullable().optional(),
  scriptText: z.string().max(20000).nullable().optional(),
  character: z.string().max(80).nullable().optional(),
  duration: z.number().positive().max(3600).optional(),
  status: z.string().min(1).max(40).optional(),
  notes: z.string().max(5000).nullable().optional(),
  directorNotes: z.string().max(5000).nullable().optional(),
});

export const TakeCreateSchema = z.object({
  assetId: cuid,
  tag: z.string().max(40).optional(),
  label: z.string().max(120).optional(),
  isActive: z.boolean().optional(),
  rating: RatingSchema.optional(),
  feedback: z.string().max(5000).optional(),
  inPoint: z.number().min(0).optional(),
  outPoint: z.number().positive().nullable().optional(),
  volumeDb: z.number().min(-60).max(24).nullable().optional(),
  playPastBeat: z.boolean().optional(),
  muted: z.boolean().optional(),
  notes: z.string().max(5000).optional(),
});

export const TakeUpdateSchema = z.object({
  isActive: z.boolean().optional(),
  rating: RatingSchema.nullable().optional(),
  feedback: z.string().max(5000).nullable().optional(),
  label: z.string().max(120).nullable().optional(),
  tag: z.string().max(40).nullable().optional(),
  inPoint: z.number().min(0).optional(),
  outPoint: z.number().positive().nullable().optional(),
  volumeDb: z.number().min(-60).max(24).nullable().optional(),
  playPastBeat: z.boolean().optional(),
  muted: z.boolean().optional(),
  notes: z.string().max(5000).nullable().optional(),
});

export const BulkSelectTakesSchema = z.object({
  mediaType: z.enum(["video", "image"]),
});

export const BulkUnselectTakesSchema = z.object({
  mediaType: z.enum(["video", "image", "audio", "all"]).optional(),
  tag: z.string().optional(),
});

// --- Timeline ---------------------------------------------------------------

export const TrackUpsertSchema = z.object({
  id: cuid.optional(),
  videoId: cuid.optional(),
  trackType: TrackTypeSchema.optional(),
  name: z.string().min(1).max(80).optional(),
  order: z.number().int().min(0).optional(),
  muted: z.boolean().optional(),
  volume: z.number().min(0).max(4).optional(),
});

export const ClipCreateSchema = z.object({
  trackId: cuid,
  assetId: cuid,
  name: z.string().max(200).optional(),
  startTime: z.number().min(0),
  duration: z.number().positive(),
  inPoint: z.number().min(0).optional(),
  outPoint: z.number().positive().optional(),
  volume: z.number().min(0).max(4).optional(),
  opacity: z.number().min(0).max(1).optional(),
});

export const ClipUpdateSchema = z.object({
  trackId: cuid.optional(),
  name: z.string().max(200).optional(),
  startTime: z.number().min(0).optional(),
  duration: z.number().positive().optional(),
  inPoint: z.number().min(0).optional(),
  outPoint: z.number().positive().optional(),
  volume: z.number().min(0).max(4).optional(),
  opacity: z.number().min(0).max(1).optional(),
});

export const TimelineFromBeatsSchema = z.object({
  /** Remove existing V1/A1 clips before laying out beats (default true). */
  clear: z.boolean().optional(),
});

// --- Assembly ---------------------------------------------------------------

export const AssemblyCreateSchema = z.object({
  type: AssemblyTypeSchema,
});

/** Attach an asset already in the library as a finished render of a video. */
export const AssemblyImportSchema = z.object({
  assetId: cuid,
  type: AssemblyTypeSchema,
  note: z.string().max(2000).optional(),
});

// --- Collaboration ----------------------------------------------------------

export const CommentCreateSchema = z.object({
  content: z.string().min(1).max(10000),
  timecode: z.number().min(0).optional(),
  /** When true the beat is flagged `needs_retake` and a `retake_requested` event is emitted. */
  requestRetake: z.boolean().optional(),
});

/** A comment on a whole project or a whole video. */
export const NoteCreateSchema = z.object({
  content: z.string().trim().min(1).max(10000),
});

export const EventsQuerySchema = z.object({
  since: z.string().optional(),
  eventType: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  unreadOnly: z.enum(["true", "false"]).optional(),
});

export const WebhookSubscribeSchema = z.object({
  url: z.string().url(),
  events: z.array(z.string().min(1).max(60)).optional(),
  secret: z.string().max(200).optional(),
});

export const TagCreateSchema = z.object({
  category: z.enum(["asset_tag", "status_tag", "project_tag"]),
  name: z.string().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export const TagUpdateSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
});
