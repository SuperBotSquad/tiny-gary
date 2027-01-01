import { badRequest, json, parseBody, parseQuery, route } from "@/server/http";
import { AssetIngestMetaSchema, AssetQuerySchema } from "@/server/schemas";
import { ingestAsset, listAssets, type IncomingFile } from "@/server/services/assets";
import { normalizeTagList } from "@/lib/tags";

export const dynamic = "force-dynamic";

export const GET = route(async ({ req }) => json(await listAssets(parseQuery(req, AssetQuerySchema))));

/**
 * Ingest an asset.
 *  - multipart/form-data: `file` + optional name, mediaType, folderId, projectId, tags (JSON array or comma list), notes
 *  - application/json: { sourcePath } or { sourceUrl } + the same metadata
 */
export const POST = route(async ({ req, actor }) => {
  const ct = req.headers.get("content-type") || "";
  if (ct.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof Blob)) throw badRequest("multipart body must include a `file` field");
    const str = (k: string) => {
      const v = form.get(k);
      return typeof v === "string" && v.length ? v : undefined;
    };
    const tagsRaw = str("tags");
    let tags: string[] | undefined;
    if (tagsRaw) {
      try {
        const parsed = JSON.parse(tagsRaw);
        tags = Array.isArray(parsed) ? normalizeTagList(parsed.map(String)) : normalizeTagList(tagsRaw);
      } catch {
        tags = normalizeTagList(tagsRaw);
      }
    }
    const meta = AssetIngestMetaSchema.parse({
      name: str("name"),
      mediaType: str("mediaType"),
      folderId: str("folderId"),
      projectId: str("projectId"),
      notes: str("notes"),
      sourceType: str("sourceType"),
      generatorModel: str("generatorModel"),
      prompt: str("prompt"),
      negativePrompt: str("negativePrompt"),
      seed: str("seed"),
      inputAssetIds: str("inputAssetIds"),
      paramsJson: str("paramsJson"),
      tags,
    });
    const incoming: IncomingFile = {
      name: (file instanceof File && file.name) || meta.name || "upload.bin",
      mimeType: file.type || null,
      stream: file.stream(),
    };
    const result = await ingestAsset(meta, incoming, actor);
    return json(result, { status: result.deduplicated ? 200 : 201 });
  }
  const meta = await parseBody(req, AssetIngestMetaSchema);
  const result = await ingestAsset(meta, null, actor);
  return json(result, { status: result.deduplicated ? 200 : 201 });
});
