import path from "node:path";

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export const env = {
  get storageDir(): string {
    return path.resolve(process.cwd(), process.env.STORAGE_DIR || "./storage");
  },
  get agentKeys(): string[] {
    return list(process.env.AGENT_API_KEYS);
  },
  get allowedEmailDomain(): string {
    return (process.env.ALLOWED_EMAIL_DOMAIN || "").toLowerCase();
  },
  get googleConfigured(): boolean {
    return Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
  },
  get ffmpeg(): string {
    return process.env.FFMPEG_PATH || "ffmpeg";
  },
  get ffprobe(): string {
    return process.env.FFPROBE_PATH || "ffprobe";
  },
  get importRoots(): string[] {
    return list(process.env.IMPORT_ALLOWED_ROOTS).map((p) => path.resolve(p));
  },
  get publicBaseUrl(): string {
    return process.env.PUBLIC_BASE_URL || "http://127.0.0.1:3100";
  },
};
