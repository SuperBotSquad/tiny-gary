import { json, parseBody, route } from "@/server/http";
import { TagUpdateSchema } from "@/server/schemas";
import { deleteTag, updateTag } from "@/server/services/tags";

export const dynamic = "force-dynamic";

type P = { id: string };

export const PATCH = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, TagUpdateSchema);
  return json(await updateTag(params.id, body));
});

export const DELETE = route<P>(async ({ params }) => {
  await deleteTag(params.id);
  return json({ ok: true });
});
