import { json, parseBody, route } from "@/server/http";
import { VideoCloneSchema } from "@/server/schemas";
import { cloneVideo } from "@/server/services/videos";

export const dynamic = "force-dynamic";

type P = { id: string };

export const POST = route<P>(async ({ req, params, actor }) => {
  const body = await parseBody(req, VideoCloneSchema);
  return json(await cloneVideo(params.id, body, actor), { status: 201 });
});
