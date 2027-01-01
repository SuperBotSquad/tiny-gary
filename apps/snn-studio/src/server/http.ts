import { NextResponse } from "next/server";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { getActor, type Actor } from "@/server/auth/actor";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const notFound = (what = "Resource") => new ApiError(404, `${what} not found`);
export const badRequest = (msg: string, details?: unknown) => new ApiError(400, msg, details);

export function json<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof ApiError) {
    return NextResponse.json({ error: err.message, details: err.details ?? null }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "Validation failed", details: err.flatten() },
      { status: 400 },
    );
  }
  const code = (err as { code?: string })?.code;
  if (code === "P2025") {
    return NextResponse.json({ error: "Resource not found" }, { status: 404 });
  }
  if (code === "P2002") {
    return NextResponse.json({ error: "Conflict: a record with the same unique value already exists" }, { status: 409 });
  }
  console.error("[api] unhandled error stack:", err instanceof Error ? (err.stack ?? err.message) : err);
  const message = err instanceof Error ? err.message : "Internal server error";
  return NextResponse.json({ error: message }, { status: 500 });
}

export async function parseBody<S extends ZodTypeAny>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown = {};
  const ct = req.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    const text = await req.text();
    if (text.trim().length) {
      try {
        raw = JSON.parse(text);
      } catch {
        throw badRequest("Body is not valid JSON");
      }
    }
  } else if (ct.includes("application/x-www-form-urlencoded")) {
    raw = Object.fromEntries(new URLSearchParams(await req.text()));
  }
  return schema.parse(raw);
}

export function parseQuery<S extends ZodTypeAny>(req: Request, schema: S): z.infer<S> {
  const url = new URL(req.url);
  const obj: Record<string, string | string[]> = {};
  for (const [k, v] of url.searchParams.entries()) {
    const existing = obj[k];
    if (existing === undefined) obj[k] = v;
    else if (Array.isArray(existing)) existing.push(v);
    else obj[k] = [existing, v];
  }
  return schema.parse(obj);
}

export interface RouteContext<P> {
  req: Request;
  actor: Actor;
  params: P;
}

type NextRouteContext<P> = { params: Promise<P> };

/**
 * Wrap a handler with authentication + error handling.
 * Both the web UI (session cookie) and agents (X-Agent-Key / X-Agent-Id) pass through here.
 */
export function route<P = Record<string, never>>(
  handler: (ctx: RouteContext<P>) => Promise<Response>,
): (req: Request, ctx: NextRouteContext<P>) => Promise<Response> {
  return async (req, ctx) => {
    try {
      const actor = await getActor(req);
      if (!actor) {
        return NextResponse.json(
          { error: "Unauthorized. Sign in or send X-Agent-Key and X-Agent-Id headers." },
          { status: 401, headers: { "WWW-Authenticate": "X-Agent-Key" } },
        );
      }
      const params = (await ctx?.params) ?? ({} as P);
      return await handler({ req, actor, params });
    } catch (err) {
      return errorResponse(err);
    }
  };
}
