import { json, parseBody, route } from "@/server/http";
import { TimelineFromBeatsSchema } from "@/server/schemas";
import { layoutFromBeats } from "@/server/services/timeline";

export const dynamic = "force-dynamic";

type P = { id: string };

export const POST = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, TimelineFromBeatsSchema);
  return json(await layoutFromBeats(params.id, body.clear ?? true));
});
