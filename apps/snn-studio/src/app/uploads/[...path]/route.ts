import fs from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { resolveUploadPath } from "@/server/media/storage";
import { mimeFromName, parseRange } from "@/server/media/range";

export const dynamic = "force-dynamic";

type P = { path: string[] };

/**
 * Authenticated media streaming with HTTP 206 byte-range support so browser
 * scrubbers and agents can seek without downloading whole files.
 */
async function serve(req: Request, params: P, headOnly: boolean): Promise<Response> {
  const rel = params.path.join("/");
  const abs = resolveUploadPath(rel);
  if (!abs) return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  const info = await stat(abs).catch(() => null);
  if (!info || !info.isFile()) return NextResponse.json({ error: "File not found" }, { status: 404 });

  const size = info.size;
  const filename = path.basename(abs);
  const url = new URL(req.url);
  const download = url.searchParams.get("download");
  const headers = new Headers({
    "Content-Type": mimeFromName(filename),
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "Last-Modified": info.mtime.toUTCString(),
    ETag: `"${size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`,
  });
  if (download) {
    const name = download === "1" || download === "true" ? filename : download;
    headers.set("Content-Disposition", `attachment; filename="${name.replace(/"/g, "")}"`);
  }

  const range = parseRange(req.headers.get("range"), size);
  if (range === "invalid") {
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }

  const start = range ? range.start : 0;
  const end = range ? range.end : size - 1;
  headers.set("Content-Length", String(end - start + 1));
  if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  const status = range ? 206 : 200;

  if (headOnly) return new Response(null, { status, headers });

  const nodeStream = fs.createReadStream(abs, { start, end });
  const body = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
  return new Response(body, { status, headers });
}

export const GET = route<P>(({ req, params }) => serve(req, params, false));
export const HEAD = route<P>(({ req, params }) => serve(req, params, true));
