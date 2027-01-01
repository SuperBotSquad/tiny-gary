import { NextResponse } from "next/server";
import { buildOpenApiDocument } from "@/server/openapi";
import { env } from "@/server/env";

export const dynamic = "force-dynamic";

/** Public discovery document (contains no secrets). */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin || env.publicBaseUrl;
  return NextResponse.json(buildOpenApiDocument(origin), {
    headers: { "Cache-Control": "public, max-age=60" },
  });
}
