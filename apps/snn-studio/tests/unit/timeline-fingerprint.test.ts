import { describe, expect, it } from "vitest";
import { jobFingerprint, timelineFingerprint } from "@/lib/timeline-fingerprint";

const clip = (assetId: string, startTime: number, extra: Partial<{ duration: number; inPoint: number; outPoint: number; volume: number; opacity: number }> = {}) => ({
  assetId,
  startTime,
  duration: 2,
  inPoint: 0,
  outPoint: 2,
  volume: 1,
  opacity: 1,
  ...extra,
});

const tracks = () => [
  { trackType: "V1_MAIN_VIDEO", muted: false, volume: 1, clips: [clip("a", 0), clip("b", 2, { volume: 0 })] },
  { trackType: "A1_DIALOGUE", muted: false, volume: 1, clips: [clip("c", 0, { volume: 1.26 })] },
  { trackType: "V2_OVERLAY", muted: false, volume: 1, clips: [] },
];

describe("timelineFingerprint", () => {
  it("is stable across ordering and tiny float noise", () => {
    const a = timelineFingerprint(tracks());
    const reordered = tracks().reverse().map((t) => ({ ...t, clips: t.clips.slice().reverse() }));
    expect(timelineFingerprint(reordered)).toBe(a);
    const noisy = tracks();
    noisy[0].clips[0].startTime = 0.0000001;
    expect(timelineFingerprint(noisy)).toBe(a);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
  });

  it("changes when anything the render reads changes", () => {
    const base = timelineFingerprint(tracks());
    const muteVideo = tracks();
    muteVideo[0].clips[0].volume = 0;
    expect(timelineFingerprint(muteVideo)).not.toBe(base);

    const muteTrack = tracks();
    muteTrack[1].muted = true;
    expect(timelineFingerprint(muteTrack)).not.toBe(base);

    const trimmed = tracks();
    trimmed[0].clips[1].duration = 1.5;
    expect(timelineFingerprint(trimmed)).not.toBe(base);

    const swapped = tracks();
    swapped[0].clips[0].assetId = "z";
    expect(timelineFingerprint(swapped)).not.toBe(base);
  });
});

describe("jobFingerprint", () => {
  it("reads the fingerprint from a parsed QA object or the raw qaJson column", () => {
    expect(jobFingerprint({ qa: { timelineFingerprint: "abc" } })).toBe("abc");
    expect(jobFingerprint({ qaJson: JSON.stringify({ timelineFingerprint: "def" }) })).toBe("def");
    expect(jobFingerprint({ qaJson: "{not json" })).toBeNull();
    expect(jobFingerprint({ qaJson: null })).toBeNull();
  });
});
