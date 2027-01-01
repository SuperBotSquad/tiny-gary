import { json, parseBody, route } from "@/server/http";
import { z } from "zod";
import { bulkSelectTakes } from "@/server/services/takes";

export const dynamic = "force-dynamic";

type P = { id: string };

const SelectSchema = z.object({
  mediaType: z.enum(["video", "image"]),
});

export const POST = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, SelectSchema);
  return json(await bulkSelectTakes(params.id, body.mediaType));
});
