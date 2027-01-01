import { json, parseBody, route } from "@/server/http";
import { TakeUpdateSchema } from "@/server/schemas";
import { deleteTake, updateTake } from "@/server/services/takes";

export const dynamic = "force-dynamic";

type P = { id: string };

export const PATCH = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, TakeUpdateSchema);
  return json(await updateTake(params.id, body));
});

export const DELETE = route<P>(async ({ params }) => json(await deleteTake(params.id)));
