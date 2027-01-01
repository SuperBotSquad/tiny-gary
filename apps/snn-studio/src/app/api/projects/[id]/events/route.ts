import { z } from "zod";
import { json, parseBody, parseQuery, route } from "@/server/http";
import { EventsQuerySchema } from "@/server/schemas";
import { listEvents, markEventsRead } from "@/server/services/events";
import { findProjectId } from "@/server/services/projects";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = route<P>(async ({ req, params }) => {
  const projectId = await findProjectId(params.id);
  const q = parseQuery(req, EventsQuerySchema);
  return json(await listEvents(projectId, q));
});

const MarkReadSchema = z.object({ ids: z.array(z.string()).optional() });

/** Mark events as read (all, or the given ids). */
export const POST = route<P>(async ({ req, params }) => {
  const projectId = await findProjectId(params.id);
  const body = await parseBody(req, MarkReadSchema);
  const res = await markEventsRead(projectId, body.ids);
  return json({ ok: true, updated: res.count });
});
