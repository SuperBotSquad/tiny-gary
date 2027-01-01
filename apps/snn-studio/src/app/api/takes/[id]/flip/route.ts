import { json, route } from "@/server/http";
import { flipTake } from "@/server/services/takes";

export const dynamic = "force-dynamic";

type P = { id: string };

/** Render a horizontally mirrored copy of an image or video take and stage it as a new candidate take. */
export const POST = route<P>(async ({ params, actor }) => {
  return json(await flipTake(params.id, actor), { status: 201 });
});
