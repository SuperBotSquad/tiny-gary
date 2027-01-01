import { json, parseBody, route } from "@/server/http";
import { TrackUpsertSchema } from "@/server/schemas";
import { upsertTrack } from "@/server/services/timeline";

export const dynamic = "force-dynamic";

/** Add a track (videoId + trackType) or configure an existing one (id + fields). */
export const POST = route(async ({ req }) => {
  const body = await parseBody(req, TrackUpsertSchema);
  return json(await upsertTrack(body), { status: body.id ? 200 : 201 });
});
