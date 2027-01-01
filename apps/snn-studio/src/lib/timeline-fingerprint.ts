/**
 * A short, deterministic fingerprint of everything the render reads from the timeline: each track's
 * mute and volume, and each clip's asset, position, trim, volume and opacity.
 *
 * The assembly worker stamps the fingerprint of the timeline it rendered into the job's QA record.
 * The editor compares it with the fingerprint of the timeline as it is now, so a rendered draft is
 * only offered for download (or shown in Proxy mode) as "current" when nothing has changed since.
 */
export interface FingerprintClip {
  assetId: string;
  startTime: number;
  duration: number;
  inPoint: number;
  outPoint: number;
  volume: number;
  opacity: number;
}

export interface FingerprintTrack {
  trackType: string;
  muted: boolean;
  volume: number;
  clips: FingerprintClip[];
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function timelineFingerprint(tracks: FingerprintTrack[]): string {
  const parts = tracks
    .slice()
    .sort((a, b) => a.trackType.localeCompare(b.trackType))
    .map((t) => {
      const clips = t.clips
        .slice()
        .sort((a, b) => a.startTime - b.startTime || a.assetId.localeCompare(b.assetId))
        .map((c) => [c.assetId, r3(c.startTime), r3(c.duration), r3(c.inPoint), r3(c.outPoint), r3(c.volume), r3(c.opacity)].join(","));
      return `${t.trackType}|${t.muted ? 1 : 0}|${r3(t.volume)}|${clips.join(";")}`;
    });
  const s = parts.join("\n");
  // Two FNV-1a 32-bit passes with different seeds: short, dependency-free, identical on server and client.
  const fnv = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  };
  return `${fnv(0x811c9dc5)}${fnv(0x01000193)}`;
}

/** The fingerprint a finished assembly job was rendered from, if it recorded one. */
export function jobFingerprint(job: { qaJson?: string | null; qa?: { timelineFingerprint?: string } | null }): string | null {
  if (job.qa && typeof job.qa === "object") return job.qa.timelineFingerprint ?? null;
  if (typeof job.qaJson === "string" && job.qaJson.trim().length > 0) {
    try {
      const parsed = JSON.parse(job.qaJson) as { timelineFingerprint?: string };
      return parsed.timelineFingerprint ?? null;
    } catch {
      return null;
    }
  }
  return null;
}
