import { json, parseBody, route } from "@/server/http";
import { WebhookSubscribeSchema } from "@/server/schemas";
import { listWebhooks, subscribeWebhook } from "@/server/services/events";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await listWebhooks()));

export const POST = route(async ({ req, actor }) => {
  const body = await parseBody(req, WebhookSubscribeSchema);
  const sub = await subscribeWebhook(actor, body);
  return json({ ...sub, secret: sub.secret ? "••••" : null }, { status: 201 });
});
