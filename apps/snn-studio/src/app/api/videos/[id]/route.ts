import { json, parseBody, route } from "@/server/http";
import { VideoUpdateSchema } from "@/server/schemas";
import { deleteVideo, getVideoFull, updateVideo } from "@/server/services/videos";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = route<P>(async ({ params }) => json(await getVideoFull(params.id)));

export const PATCH = route<P>(async ({ req, params, actor }) => {
  const body = await parseBody(req, VideoUpdateSchema);
  return json(await updateVideo(params.id, body, actor));
});

export const DELETE = route<P>(async ({ params }) => json(await deleteVideo(params.id)));
