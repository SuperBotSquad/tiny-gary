import { badRequest, json, route } from "@/server/http";
import { replaceAssetFile } from "@/server/services/assets";

export const dynamic = "force-dynamic";

type P = { id: string };

/** Replace the underlying media file (multipart `file`). The asset id and every reference to it are preserved. */
export const POST = route<P>(async ({ req, params }) => {
  const ct = req.headers.get("content-type") || "";
  if (!ct.includes("multipart/form-data")) throw badRequest("Send multipart/form-data with a `file` field");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof Blob)) throw badRequest("multipart body must include a `file` field");
  const asset = await replaceAssetFile(params.id, {
    name: (file instanceof File && file.name) || "replacement.bin",
    mimeType: file.type || null,
    stream: file.stream(),
  });
  return json(asset);
});
