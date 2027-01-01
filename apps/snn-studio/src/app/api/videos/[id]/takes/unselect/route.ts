import { z } from "zod";
import { json, parseBody, route } from "@/server/http";
import { bulkUnselectTakes } from "@/server/services/takes";

export const dynamic = "force-dynamic";

type P = { id: string };

const Schema = z.object({
  mediaType: z.enum(["video", "image", "audio", "all"]).optional(),
  tag: z.string().optional(),
});

export const POST = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, Schema);
  return json(await bulkUnselectTakes(params.id, body));
});
