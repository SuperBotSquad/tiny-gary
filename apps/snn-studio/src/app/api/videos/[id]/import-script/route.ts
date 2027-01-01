import { json, parseBody, route } from "@/server/http";
import { ImportScriptSchema } from "@/server/schemas";
import { importScript } from "@/server/services/videos";

export const dynamic = "force-dynamic";

type P = { id: string };

export const POST = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, ImportScriptSchema);
  return json(await importScript(params.id, body), { status: 201 });
});
