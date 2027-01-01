import { z } from "zod";
import { json, parseBody, route } from "@/server/http";
import { updateComment, deleteComment } from "@/server/services/beats";

export const dynamic = "force-dynamic";

type P = { id: string };

const UpdateSchema = z.object({
  resolved: z.boolean().optional(),
  content: z.string().min(1).optional(),
});

export const PATCH = route<P>(async ({ req, params }) => {
  const body = await parseBody(req, UpdateSchema);
  return json(await updateComment(params.id, body));
});

export const DELETE = route<P>(async ({ params }) => {
  return json(await deleteComment(params.id));
});
