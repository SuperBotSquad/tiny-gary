import { json, parseBody, route } from "@/server/http";
import { AssetUpdateSchema } from "@/server/schemas";
import { deleteAsset, getAssetWithUsage, updateAsset } from "@/server/services/assets";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = route<P>(async ({ params }) => json(await getAssetWithUsage(params.id)));

export const PATCH = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, AssetUpdateSchema);
  return json(await updateAsset(params.id, body));
});

/** Soft-archives by default; `?hard=true` permanently deletes the record (and unreferenced files). */
export const DELETE = route<P>(async ({ req, params }) => {
  const hard = new URL(req.url).searchParams.get("hard") === "true";
  return json(await deleteAsset(params.id, hard));
});
