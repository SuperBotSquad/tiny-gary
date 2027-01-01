import { json, route } from "@/server/http";
import { env } from "@/server/env";

export const dynamic = "force-dynamic";

export const GET = route(async ({ actor }) =>
  json({ ...actor, googleConfigured: env.googleConfigured }),
);
