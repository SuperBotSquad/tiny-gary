import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { env } from "@/server/env";

export const STORAGE_SUBDIRS = ["media", "proxies", "renders", "tmp"] as const;
export type StorageSubdir = (typeof STORAGE_SUBDIRS)[number];

export const UPLOADS_PREFIX = "/uploads/";

export async function ensureStorage(): Promise<string> {
  const root = env.storageDir;
  await Promise.all(STORAGE_SUBDIRS.map((d) => fs.mkdir(path.join(root, d), { recursive: true })));
  return root;
}

export function safeFilename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return (base || "file").slice(0, 160);
}

export function uniqueName(originalName: string, ext?: string): string {
  const parsed = path.parse(safeFilename(originalName));
  const extension = ext ?? parsed.ext;
  const stamp = Date.now().toString(36);
  const rand = randomBytes(4).toString("hex");
  return `${parsed.name.slice(0, 80)}-${stamp}${rand}${extension}`;
}

/** Absolute filesystem path for a file inside a storage subdir. */
export function storagePath(subdir: StorageSubdir, filename: string): string {
  return path.join(env.storageDir, subdir, filename);
}

/** Public URL (served by /uploads/[...path]) for a file inside a storage subdir. */
export function urlFor(subdir: StorageSubdir, filename: string): string {
  return `${UPLOADS_PREFIX}${subdir}/${encodeURIComponent(filename)}`;
}

/**
 * Resolve an /uploads/... URL (or a bare "subdir/filename" path) to an absolute path.
 * Returns null when the path escapes the storage root.
 */
export function resolveUploadPath(urlOrPath: string): string | null {
  let rel = urlOrPath;
  if (rel.startsWith(UPLOADS_PREFIX)) rel = rel.slice(UPLOADS_PREFIX.length);
  rel = rel.split("?")[0];
  rel = rel
    .split("/")
    .map((seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    })
    .join("/");
  const root = env.storageDir;
  const abs = path.resolve(root, rel);
  const relative = path.relative(root, abs);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return abs;
}

export function isPathAllowedForImport(p: string): boolean {
  const abs = path.resolve(p);
  const roots = env.importRoots;
  if (roots.length === 0) return false;
  return roots.some((root) => {
    const rel = path.relative(root, abs);
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
  });
}

export async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function removeQuietly(p: string | null | undefined): Promise<void> {
  if (!p) return;
  try {
    await fs.rm(p, { force: true });
  } catch {
    /* ignore */
  }
}
