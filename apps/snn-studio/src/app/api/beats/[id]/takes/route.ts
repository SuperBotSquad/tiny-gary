import { json, parseBody, route } from "@/server/http";
import { TakeCreateSchema } from "@/server/schemas";
import { addTake } from "@/server/services/takes";

export const dynamic = "force-dynamic";

type P = { id: string };

export const POST = route<P>(async ({ req, params, actor }) => {
  const body = await parseBody(req, TakeCreateSchema);
  return json(await addTake(params.id, body, actor), { status: 201 });
});
