import { json, parseBody, route } from "@/server/http";
import { ClipCreateSchema } from "@/server/schemas";
import { addClip } from "@/server/services/timeline";

export const dynamic = "force-dynamic";

export const POST = route(async ({ req }) => {
  const body = await parseBody(req, ClipCreateSchema);
  return json(await addClip(body), { status: 201 });
});
