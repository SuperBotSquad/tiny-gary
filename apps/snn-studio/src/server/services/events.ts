import { createHmac } from "node:crypto";
import { prisma } from "@/server/db";
import type { Actor } from "@/server/auth/actor";
import type { z } from "zod";
import type { EventsQuerySchema, WebhookSubscribeSchema } from "@/server/schemas";

export const EVENT_TYPES = [
  "retake_requested",
  "beat_approved",
  "take_staged",
  "assembly_ready",
  "assembly_failed",
  "comment_added",
  "video_created",
  "video_status_changed",
  "asset_ingested",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export interface EmitEventInput {
  projectId: string;
  videoId?: string | null;
  beatId?: string | null;
  eventType: EventType;
  actor: Actor;
  message: string;
  payload?: Record<string, unknown>;
}

export async function emitEvent(input: EmitEventInput) {
  const event = await prisma.notificationEvent.create({
    data: {
      projectId: input.projectId,
      videoId: input.videoId ?? null,
      beatId: input.beatId ?? null,
      eventType: input.eventType,
      authorName: input.actor.name,
      authorType: input.actor.type,
      message: input.message,
      payloadJson: input.payload ? JSON.stringify(input.payload) : null,
    },
  });
  void dispatchWebhooks(event).catch((err) => console.error("[webhooks] dispatch failed", err));
  return event;
}

type StoredEvent = Awaited<ReturnType<typeof prisma.notificationEvent.create>>;

export function serializeEvent(e: StoredEvent) {
  let payload: unknown = null;
  if (e.payloadJson && typeof e.payloadJson === "string" && e.payloadJson.trim().length > 0) {
    try {
      payload = JSON.parse(e.payloadJson);
    } catch {
      payload = null;
    }
  }
  return { ...e, payload };
}

async function dispatchWebhooks(event: StoredEvent) {
  const subs = await prisma.webhookSubscription.findMany({ where: { active: true } });
  if (subs.length === 0) return;
  const body = JSON.stringify({ event: serializeEvent(event) });
  await Promise.all(
    subs.map(async (sub) => {
      try {
        if (sub.events && typeof sub.events === "string" && sub.events.trim().length > 0) {
          try {
            const list = JSON.parse(sub.events) as string[];
            if (Array.isArray(list) && list.length && !list.includes(event.eventType)) return;
          } catch {
            /* no filter */
          }
        }
        const headers: Record<string, string> = {
          "content-type": "application/json",
          "x-snn-event": event.eventType,
          "x-snn-delivery": event.id,
        };
        if (sub.secret) headers["x-snn-signature"] = createHmac("sha256", sub.secret).update(body).digest("hex");
        await fetch(sub.url, { method: "POST", headers, body, signal: AbortSignal.timeout(5000) });
      } catch (err) {
        console.warn(`[webhooks] ${sub.url} failed: ${(err as Error).message}`);
      }
    }),
  );
}

export async function listEvents(projectId: string, q: z.infer<typeof EventsQuerySchema>) {
  const events = await prisma.notificationEvent.findMany({
    where: {
      projectId,
      ...(q.eventType ? { eventType: q.eventType } : {}),
      ...(q.since ? { createdAt: { gt: new Date(q.since) } } : {}),
      ...(q.unreadOnly === "true" ? { read: false } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: q.limit ?? 100,
  });
  return events.map(serializeEvent);
}

export async function markEventsRead(projectId: string, ids?: string[]) {
  return prisma.notificationEvent.updateMany({
    where: { projectId, ...(ids?.length ? { id: { in: ids } } : {}) },
    data: { read: true },
  });
}

export async function subscribeWebhook(actor: Actor, body: z.infer<typeof WebhookSubscribeSchema>) {
  return prisma.webhookSubscription.create({
    data: {
      url: body.url,
      agentId: actor.id,
      events: body.events?.length ? JSON.stringify(body.events) : null,
      secret: body.secret ?? null,
    },
  });
}

export async function listWebhooks() {
  const subs = await prisma.webhookSubscription.findMany({ orderBy: { createdAt: "desc" } });
  return subs.map((s) => {
    let parsedEvents: string[] = [];
    if (s.events && typeof s.events === "string" && s.events.trim().length > 0) {
      try {
        const v = JSON.parse(s.events);
        if (Array.isArray(v)) parsedEvents = v;
      } catch {
        parsedEvents = [];
      }
    }
    return { ...s, secret: s.secret ? "••••" : null, events: parsedEvents };
  });
}

export async function deleteWebhook(id: string) {
  return prisma.webhookSubscription.delete({ where: { id } });
}
