import { json, parseBody, route } from "@/server/http";
import { ClipUpdateSchema } from "@/server/schemas";
import { deleteClip, updateClip } from "@/server/services/timeline";

export const dynamic = "force-dynamic";

type P = { id: string };

export const PATCH = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, ClipUpdateSchema);
  return json(await updateClip(params.id, body));
});

export const DELETE = route<P>(async ({ params }) => json(await deleteClip(params.id)));
