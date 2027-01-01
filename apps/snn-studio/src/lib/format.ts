export function formatTimecode(seconds: number, fps = 30): string {
  const s = Math.max(0, seconds || 0);
  const mm = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  const frames = Math.floor((s - Math.floor(s)) * fps);
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}.${String(frames).padStart(2, "0")}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatRelative(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 45) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString();
}

export const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  prepped: "Prepped",
  review: "Review",
  in_progress: "In Progress",
  needs_review: "Needs Review",
  needs_retake: "Needs Retake",
  approved: "Approved",
  rendered: "Ready",
  ready: "Ready",
  active: "Active",
  completed: "Completed",
  done: "Done",
  published: "Published",
  archived: "Archived",
  dead: "Dead",
  shelved: "Shelved",
  queued: "Queued",
  processing: "Processing",
  failed: "Failed",
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function aspectDimensions(aspect: string, quality: "preview" | "master"): { width: number; height: number } {
  const long = quality === "master" ? 1920 : 1280;
  const short = quality === "master" ? 1080 : 720;
  switch (aspect) {
    case "9:16":
      return { width: short, height: long };
    case "1:1":
      return { width: short, height: short };
    default:
      return { width: long, height: short };
  }
}

export function formatGainDb(gain: number): string {
  if (gain <= 0.0001) return "-inf dB";
  const db = 20 * Math.log10(gain);
  const sign = db > 0.05 ? "+" : "";
  return `${sign}${db.toFixed(1)} dB`;
}
