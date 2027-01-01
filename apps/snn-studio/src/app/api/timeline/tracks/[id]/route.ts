import { json, parseBody, route } from "@/server/http";
import { TrackUpsertSchema } from "@/server/schemas";
import { deleteTrack, upsertTrack } from "@/server/services/timeline";

export const dynamic = "force-dynamic";

type P = { id: string };

export const PATCH = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, TrackUpsertSchema.omit({ id: true }));
  return json(await upsertTrack({ ...body, id: params.id }));
});

export const DELETE = route<P>(async ({ params }) => json(await deleteTrack(params.id)));
