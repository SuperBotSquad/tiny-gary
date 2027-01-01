import { z, type ZodTypeAny } from "zod";
import * as S from "@/server/schemas";
import { EVENT_TYPES } from "@/server/services/events";

/**
 * OpenAPI 3.1 document for the symmetric REST API.
 * Request bodies are derived from the same zod schemas the route handlers validate with,
 * so documentation cannot drift from behaviour.
 */

type Method = "get" | "post" | "patch" | "delete";

interface Op {
  method: Method;
  path: string;
  summary: string;
  tag: string;
  description?: string;
  body?: ZodTypeAny | "multipart-asset";
  query?: ZodTypeAny;
  params?: string[];
  responseDescription?: string;
  status?: number;
}

const ID = (name: string) => ({
  name,
  in: "path",
  required: true,
  schema: { type: "string" },
});

const ops: Op[] = [
  // Identity
  { method: "get", path: "/api/me", summary: "Who am I", tag: "Identity", description: "Returns the authenticated actor (human session or agent key)." },

  // Projects
  { method: "get", path: "/api/projects", summary: "List all projects", tag: "Projects" },
  { method: "post", path: "/api/projects", summary: "Create project", tag: "Projects", body: S.ProjectCreateSchema, status: 201 },
  { method: "get", path: "/api/projects/{id}", summary: "Get project with videos & folders", tag: "Projects", params: ["id"], description: "Accepts an id or slug." },
  { method: "patch", path: "/api/projects/{id}", summary: "Update project", tag: "Projects", params: ["id"], body: S.ProjectUpdateSchema },
  { method: "delete", path: "/api/projects/{id}", summary: "Delete project", tag: "Projects", params: ["id"] },
  { method: "get", path: "/api/projects/{id}/videos", summary: "List video deliverables in a project", tag: "Videos", params: ["id"] },
  { method: "post", path: "/api/projects/{id}/videos", summary: "Create video deliverable", tag: "Videos", params: ["id"], body: S.VideoCreateSchema, status: 201, description: "Creates the video with the four default tracks (V1, V2, A1, A2)." },
  { method: "get", path: "/api/projects/{id}/events", summary: "Poll project activity events", tag: "Events", params: ["id"], query: S.EventsQuerySchema, description: `Event types: ${EVENT_TYPES.join(", ")}.` },
  { method: "post", path: "/api/projects/{id}/events", summary: "Mark events read", tag: "Events", params: ["id"], body: z.object({ ids: z.array(z.string()).optional() }) },

  // Videos
  { method: "get", path: "/api/videos/{id}", summary: "Get full video (beats, takes, timeline, assemblies)", tag: "Videos", params: ["id"] },
  { method: "patch", path: "/api/videos/{id}", summary: "Update video metadata or status", tag: "Videos", params: ["id"], body: S.VideoUpdateSchema, description: "`status` is one of `draft` | `in_progress` | `needs_review` | `needs_retake` | `approved` | `rendered` (working states, shown under Active), or `done` (finished, not published), `published`, `archived` (shelved, may return), `dead` (abandoned). Each of the last four has its own tab on the project page." },
  { method: "delete", path: "/api/videos/{id}", summary: "Delete video", tag: "Videos", params: ["id"] },
  { method: "post", path: "/api/videos/{id}/clone", summary: "Clone video (beats, takes, timeline)", tag: "Videos", params: ["id"], body: S.VideoCloneSchema, status: 201 },
  { method: "post", path: "/api/videos/{id}/import-script", summary: "Paste script & auto-split into beats", tag: "Beats", params: ["id"], body: S.ImportScriptSchema, status: 201, description: "Blank lines separate beats. `SPEAKER: line` sets the character. `# Title` on the first line names the beat." },
  { method: "get", path: "/api/videos/{id}/beats", summary: "List beats with takes", tag: "Beats", params: ["id"] },
  { method: "post", path: "/api/videos/{id}/beats", summary: "Add beat", tag: "Beats", params: ["id"], body: S.BeatCreateSchema, status: 201, description: "Every field is optional. `scriptText`, `directorNotes`, `character`, `duration` and `status` are stored on create, so no follow-up `PATCH` is needed. `notes` is a legacy alias of `directorNotes`; when both are sent `directorNotes` wins. `order` inserts the beat at that position (default: the end)." },
  { method: "get", path: "/api/videos/{id}/beats/{beatId}/comments", summary: "List comments on a beat", tag: "Collaboration", params: ["id", "beatId"] },
  { method: "post", path: "/api/videos/{id}/beats/{beatId}/comments", summary: "Post feedback / retake note", tag: "Collaboration", params: ["id", "beatId"], body: S.CommentCreateSchema, status: 201, description: "With `requestRetake: true` the beat becomes `needs_retake` and a `retake_requested` event is emitted." },
  { method: "get", path: "/api/videos/{id}/comments", summary: "List comments on the whole video", tag: "Collaboration", params: ["id"] },
  { method: "post", path: "/api/videos/{id}/comments", summary: "Comment on the whole video", tag: "Collaboration", params: ["id"], body: S.NoteCreateSchema, status: 201, description: "A note about the video as a whole (not one beat). Emits `comment_added`. Edit, resolve or delete it with `/api/comments/{id}`." },
  { method: "get", path: "/api/projects/{id}/comments", summary: "List comments on the whole project", tag: "Collaboration", params: ["id"] },
  { method: "post", path: "/api/projects/{id}/comments", summary: "Comment on the whole project", tag: "Collaboration", params: ["id"], body: S.NoteCreateSchema, status: 201, description: "A note about the project as a whole. `{id}` is the project id or slug. Emits `comment_added`. Edit, resolve or delete it with `/api/comments/{id}`." },
  { method: "get", path: "/api/videos/{id}/timeline", summary: "Get multi-track timeline", tag: "Timeline", params: ["id"] },
  { method: "post", path: "/api/videos/{id}/timeline/from-beats", summary: "Lay active takes onto V1/A1 in beat order", tag: "Timeline", params: ["id"], body: S.TimelineFromBeatsSchema },
  { method: "post", path: "/api/videos/{id}/assembly", summary: "Trigger assembly (preview_proxy | master_export)", tag: "Assembly", params: ["id"], body: S.AssemblyCreateSchema, status: 202 },
  { method: "get", path: "/api/videos/{id}/assemblies", summary: "List assemblies for a video", tag: "Assembly", params: ["id"] },
  { method: "post", path: "/api/videos/{id}/assemblies", summary: "Attach a library asset as a finished render", tag: "Assembly", params: ["id"], body: S.AssemblyImportSchema, status: 201, description: "For cuts made outside the assembly engine. Ingest the file with `POST /api/assets` first, then attach it here as `preview_proxy` or `master_export`. The file is measured like an export (A/V sync, and loudness for masters) and the job's `qa.external` is true." },

  // Beats & takes
  { method: "get", path: "/api/beats/{id}", summary: "Get beat", tag: "Beats", params: ["id"] },
  { method: "patch", path: "/api/beats/{id}", summary: "Update beat (status approved / needs_retake emits events)", tag: "Beats", params: ["id"], body: S.BeatUpdateSchema, description: "Set `videoId` to move the beat, with its takes and comments, to another video (`order` is its position there; omitted = the end; the timelines of both videos should then be rebuilt with `timeline/from-beats`). Update beat metadata, `directorNotes` (dialogue, staging, camera notes), `title`, `duration`, or `status` (`draft` | `review` | `needs_retake` | `approved`). Changing status to `approved` or `needs_retake` emits webhook and activity events." },
  { method: "delete", path: "/api/beats/{id}", summary: "Delete beat and re-index", tag: "Beats", params: ["id"], description: "Deletes the beat and re-indexes remaining beats. Candidate takes are unbound from the beat; source assets remain safe in the library." },
  { method: "post", path: "/api/beats/{id}/duplicate", summary: "Duplicate beat with takes and shift subsequent beats", tag: "Beats", params: ["id"], status: 201, description: "Duplicates the beat and its candidate takes, inserting the copy directly after and shifting subsequent beats forward." },
  { method: "post", path: "/api/beats/{id}/takes", summary: "Add candidate take or reference asset", tag: "Takes", params: ["id"], body: S.TakeCreateSchema, status: 201, description: "Stages an asset as a candidate take or reference asset on a beat. Omitting `tag` derives it from asset media type (`start_image`, `stop_image`, `video`, `audio`). For reference assets, set `tag: 'reference'` and optional `notes` with director intent ('Why is this included?'). Single-winner enforcement guarantees only one active visual take per beat, while reference assets support unlimited concurrent active references." },
  { method: "patch", path: "/api/takes/{id}", summary: "Update take (set active, rate, notes, trim)", tag: "Takes", params: ["id"], body: S.TakeUpdateSchema, description: "Updates take state. `isActive: true` sets the approved winner (automatically unsets competing visual takes for start/video/stop plates; allows multi-active references). `isActive: false` deselects the take and empties the stage (natural toggle). `notes: string` records director intent ('Why is this included?'). `rating: 'winner' | 'needs_review' | 'needs_work' | 'neutral'`. `feedback: string` records revision notes for AI agents. `volumeDb` and `playPastBeat` configure audio stems. `muted: true` silences a video take's own (baked-in) audio in the beat preview, the whole-video preview and the render." },
  { method: "post", path: "/api/takes/{id}/flip", summary: "Flip take horizontally into a new candidate take", tag: "Takes", params: ["id"], status: 201, description: "Renders a horizontally mirrored copy of an image or video take with FFmpeg (`hflip`), ingests it as a generated asset in the same project (tagged `flipped`, `inputAssetIds` = source asset) and stages it on the same beat with the same tag as a new, inactive candidate take. Returns the new take." },
  { method: "delete", path: "/api/takes/{id}", summary: "Delete take", tag: "Takes", params: ["id"], description: "Unbinds candidate take from the beat. Original asset remains intact in the project library." },
  { method: "post", path: "/api/videos/{id}/takes/select", summary: "Bulk select takes for video", tag: "Takes", params: ["id"], body: S.BulkSelectTakesSchema, description: "Bulk activates the latest candidate take of the given mediaType (`video` or `image`) across all beats in the video." },
  { method: "post", path: "/api/videos/{id}/takes/unselect", summary: "Bulk unselect takes for video", tag: "Takes", params: ["id"], body: S.BulkUnselectTakesSchema, description: "Bulk deactivates takes matching mediaType (`video`, `image`, `audio`, or `all`) or tag across all beats in the video." },
  { method: "patch", path: "/api/comments/{id}", summary: "Update comment (content, resolved)", tag: "Collaboration", params: ["id"], body: z.object({ resolved: z.boolean().optional(), content: z.string().optional() }) },
  { method: "delete", path: "/api/comments/{id}", summary: "Delete comment", tag: "Collaboration", params: ["id"] },

  // Folders & assets
  { method: "get", path: "/api/folders", summary: "List folders", tag: "Assets", query: S.FolderQuerySchema, description: "List folders. Filter by `projectId`, `isGlobal`, or `scope: 'all' | 'project' | 'global' | 'shared'`." },
  { method: "post", path: "/api/folders", summary: "Create folder", tag: "Assets", body: S.FolderCreateSchema, status: 201 },
  { method: "patch", path: "/api/folders/{id}", summary: "Rename / move folder", tag: "Assets", params: ["id"], body: S.FolderUpdateSchema },
  { method: "delete", path: "/api/folders/{id}", summary: "Delete folder", tag: "Assets", params: ["id"] },
  { method: "get", path: "/api/assets", summary: "Search & list assets", tag: "Assets", query: S.AssetQuerySchema, description: "Search & list assets with multi-project scope support. Query parameter `scope: 'all' | 'project' | 'global' | 'shared'` (`all` returns universal catalog across all projects with project relations; `project` filters by `projectId`; `shared` or `global` filters by cross-project assets where `projectId` is null). Filter by `mediaType`, `tags`, `folderId`, `sourceType`, `q` search query, and pagination. `hash` (SHA-256 hex of the file bytes) finds an exact file, so a client can check whether media is already in the Studio before uploading." },
  { method: "post", path: "/api/assets", summary: "Ingest asset (upload, sourcePath or sourceUrl)", tag: "Assets", body: "multipart-asset", status: 201, description: "SHA-256 deduplicated. Generates a 720p proxy and waveform peaks in the background. Returns `{ asset, deduplicated }`." },
  { method: "get", path: "/api/assets/{id}", summary: "Get asset with waveform & usage", tag: "Assets", params: ["id"] },
  { method: "patch", path: "/api/assets/{id}", summary: "Update asset metadata", tag: "Assets", params: ["id"], body: S.AssetUpdateSchema },
  { method: "post", path: "/api/assets/{id}/replace", summary: "Replace media file (keeps id and references)", tag: "Assets", params: ["id"], body: "multipart-asset" },
  { method: "delete", path: "/api/assets/{id}", summary: "Archive or permanently delete asset", tag: "Assets", params: ["id"], query: z.object({ hard: z.enum(["true", "false"]).optional() }), description: "Deletes or archives an asset. Set `?hard=true` to permanently delete the asset and remove media and proxy files from disk. Omitting or `?hard=false` soft-archives the asset." },

  // Timeline
  { method: "post", path: "/api/timeline/tracks", summary: "Add or configure a track", tag: "Timeline", body: S.TrackUpsertSchema, status: 201 },
  { method: "patch", path: "/api/timeline/tracks/{id}", summary: "Configure track (mute, volume, name)", tag: "Timeline", params: ["id"], body: S.TrackUpsertSchema.omit({ id: true }) },
  { method: "delete", path: "/api/timeline/tracks/{id}", summary: "Delete track", tag: "Timeline", params: ["id"] },
  { method: "post", path: "/api/timeline/clips", summary: "Place clip on a track", tag: "Timeline", body: S.ClipCreateSchema, status: 201 },
  { method: "patch", path: "/api/timeline/clips/{id}", summary: "Adjust clip timing / trims / volume", tag: "Timeline", params: ["id"], body: S.ClipUpdateSchema },
  { method: "delete", path: "/api/timeline/clips/{id}", summary: "Remove clip", tag: "Timeline", params: ["id"] },

  // Assembly
  { method: "get", path: "/api/assembly/{id}", summary: "Poll assembly job", tag: "Assembly", params: ["id"] },
  { method: "delete", path: "/api/assembly/{id}", summary: "Remove a render", tag: "Assembly", params: ["id"], description: "Deletes the job and the files the engine wrote for it. An attached library asset is kept. A queued or processing job returns 400." },

  // Webhooks & admin
  { method: "get", path: "/api/webhooks/subscribe", summary: "List webhook subscriptions", tag: "Events" },
  { method: "post", path: "/api/webhooks/subscribe", summary: "Register webhook for event push", tag: "Events", body: S.WebhookSubscribeSchema, status: 201, description: "Deliveries are POSTed as `{ event }` with `X-SNN-Event` and, when a secret is set, `X-SNN-Signature` (HMAC-SHA256 hex)." },
  { method: "delete", path: "/api/webhooks/{id}", summary: "Remove webhook", tag: "Events", params: ["id"] },
  { method: "get", path: "/api/admin/tags", summary: "List config tags", tag: "Admin", query: z.object({ category: z.enum(["asset_tag", "status_tag", "project_tag"]).optional() }) },
  { method: "post", path: "/api/admin/tags", summary: "Add tag", tag: "Admin", body: S.TagCreateSchema, status: 201 },
  { method: "patch", path: "/api/admin/tags/{id}", summary: "Update tag", tag: "Admin", params: ["id"], body: S.TagUpdateSchema },
  { method: "delete", path: "/api/admin/tags/{id}", summary: "Remove tag", tag: "Admin", params: ["id"] },

  // Media
  { method: "get", path: "/uploads/{path}", summary: "Stream media (HTTP 206 byte ranges)", tag: "Media", params: ["path"], description: "Authenticated. Supports `Range` requests and `?download=1`." },
];

function toSchema(schema: ZodTypeAny) {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

function queryParams(schema: ZodTypeAny) {
  const json = toSchema(schema) as { properties?: Record<string, unknown>; required?: string[] };
  return Object.entries(json.properties ?? {}).map(([name, prop]) => ({
    name,
    in: "query",
    required: json.required?.includes(name) ?? false,
    schema: prop,
  }));
}

const multipartAsset = {
  content: {
    "multipart/form-data": {
      schema: {
        type: "object",
        required: ["file"],
        properties: {
          file: { type: "string", format: "binary" },
          name: { type: "string" },
          mediaType: { type: "string", enum: ["video", "audio", "image"] },
          projectId: { type: "string" },
          folderId: { type: "string" },
          tags: { type: "string", description: "JSON array or comma-separated list" },
          notes: { type: "string" },
        },
      },
    },
    "application/json": { schema: toSchema(S.AssetIngestMetaSchema) },
  },
};

export function buildOpenApiDocument(baseUrl: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const op of ops) {
    const entry: Record<string, unknown> = {
      summary: op.summary,
      tags: [op.tag],
      operationId: `${op.method}_${op.path.replace(/[{}]/g, "").replace(/[^a-zA-Z0-9]+/g, "_")}`,
      security: [{ agentKey: [], agentId: [] }, { session: [] }],
    };
    if (op.description) entry.description = op.description;
    const parameters = [...(op.params ?? []).map(ID), ...(op.query ? queryParams(op.query) : [])];
    if (parameters.length) entry.parameters = parameters;
    if (op.body) {
      entry.requestBody =
        op.body === "multipart-asset"
          ? { required: true, ...multipartAsset }
          : { required: true, content: { "application/json": { schema: toSchema(op.body) } } };
    }
    entry.responses = {
      [String(op.status ?? 200)]: { description: op.responseDescription ?? "Success" },
      "400": { description: "Validation error" },
      "401": { description: "Unauthorized" },
      "404": { description: "Not found" },
    };
    paths[op.path] ??= {};
    paths[op.path][op.method] = entry;
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "SNN Studio API",
      version: "2.5.0",
      description:
        "Symmetric REST API for the SNN Video Studio. Anything a human can do in the web UI, an agent can do here, and vice versa. " +
        "Agents authenticate with `X-Agent-Key` and `X-Agent-Id` headers; humans use the NextAuth session cookie.",
    },
    servers: [{ url: baseUrl }],
    tags: ["Identity", "Projects", "Videos", "Beats", "Takes", "Assets", "Timeline", "Assembly", "Collaboration", "Events", "Admin", "Media"].map((name) => ({ name })),
    components: {
      securitySchemes: {
        agentKey: { type: "apiKey", in: "header", name: "X-Agent-Key" },
        agentId: { type: "apiKey", in: "header", name: "X-Agent-Id" },
        session: { type: "apiKey", in: "cookie", name: "authjs.session-token" },
      },
    },
    paths,
  };
}

export const OPENAPI_PATHS = ops.map((o) => `${o.method.toUpperCase()} ${o.path}`);
