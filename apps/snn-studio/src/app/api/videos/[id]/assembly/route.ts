import { json, parseBody, route } from "@/server/http";
import { AssemblyCreateSchema } from "@/server/schemas";
import { createAssembly, serializeJob } from "@/server/services/assembly";

export const dynamic = "force-dynamic";

type P = { id: string };

export const POST = route<P>(async ({ req, params, actor }) => {
  const body = await parseBody(req, AssemblyCreateSchema);
  const job = await createAssembly(params.id, body.type, actor);
  return json(serializeJob(job), { status: 202 });
});
