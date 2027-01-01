import { json, route } from "@/server/http";
import { deleteWebhook } from "@/server/services/events";

export const dynamic = "force-dynamic";

type P = { id: string };

export const DELETE = route<P>(async ({ params }) => {
  await deleteWebhook(params.id);
  return json({ ok: true });
});
