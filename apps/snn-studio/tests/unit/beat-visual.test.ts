import { describe, expect, it } from "vitest";
import {
  dbToGain,
  getTakeCategory,
  planBeat,
  resolveBeatAudio,
  resolveBeatVisual,
  timelineMatchesBeats,
  videoTakeGain,
} from "@/lib/beat-visual";

type T = {
  id: string;
  assetId: string;
  tag: string | null;
  label?: string | null;
  isActive: boolean;
  muted?: boolean;
  volumeDb?: number | null;
  inPoint?: number | null;
  outPoint?: number | null;
  playPastBeat?: boolean | null;
  asset: { mediaType: string; name?: string | null; duration?: number | null };
};

const take = (id: string, tag: string | null, mediaType: string, isActive: boolean, extra: Partial<T> = {}): T => ({
  id,
  assetId: `asset-${id}`,
  tag,
  isActive,
  asset: { mediaType, name: `${id}.bin`, duration: mediaType === "image" ? null : 4 },
  ...extra,
});

describe("getTakeCategory", () => {
  it("classifies takes the way the beat card drawers do", () => {
    expect(getTakeCategory(take("a", "reference", "image", true))).toBe("reference");
    expect(getTakeCategory(take("b", "ref_character", "image", true))).toBe("reference");
    expect(getTakeCategory(take("c", "stop_image", "image", true))).toBe("stop_image");
    expect(getTakeCategory(take("d", "audio_music", "audio", true))).toBe("audio");
    expect(getTakeCategory(take("e", "video_render", "video", true))).toBe("video");
    expect(getTakeCategory(take("f", "starter", "image", true))).toBe("start_image");
    expect(getTakeCategory(take("g", null, "image", true, { asset: { mediaType: "image", name: "scene_end_frame.png" } }))).toBe("stop_image");
  });
});

describe("resolveBeatVisual", () => {
  it("plays the active video take", () => {
    const takes = [take("v1", "video", "video", false), take("v2", "video", "video", true), take("s1", "start_image", "image", true)];
    expect(resolveBeatVisual(takes)?.id).toBe("v2");
  });

  it("plays the first video candidate over an active start image (a beat with a video is a video beat)", () => {
    const takes = [take("s1", "start_image", "image", true), take("v1", "video", "video", false), take("v2", "video", "video", false)];
    expect(resolveBeatVisual(takes)?.id).toBe("v1");
  });

  it("falls back to the active start image, then the first one, when the beat has no video", () => {
    expect(resolveBeatVisual([take("s1", "start_image", "image", false), take("s2", "start_image", "image", true)])?.id).toBe("s2");
    expect(resolveBeatVisual([take("s1", "start_image", "image", false), take("s2", "start_image", "image", false)])?.id).toBe("s1");
  });

  it("ignores reference and stop-image takes", () => {
    const takes = [take("r1", "reference", "video", true), take("e1", "stop_image", "image", true)];
    expect(resolveBeatVisual(takes)).toBeNull();
  });
});

describe("resolveBeatAudio", () => {
  it("plays active stems only and never voice-reference samples", () => {
    const takes = [
      take("a1", "audio", "audio", true),
      take("a2", "audio", "audio", false),
      take("a3", "audio", "audio", true, { label: "Earl voice reference" }),
      take("a4", "reference", "audio", true),
    ];
    expect(resolveBeatAudio(takes).map((t) => t.id)).toEqual(["a1"]);
  });
});

describe("video audio gain", () => {
  it("maps dB to a rounded linear gain", () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(-6)).toBe(0.5);
    expect(dbToGain(-60)).toBe(0);
    expect(dbToGain(6)).toBe(2);
    expect(dbToGain(null)).toBe(1);
  });

  it("lays a video take out at its trimmed gain, silent when muted, and images at 0", () => {
    expect(videoTakeGain(take("v", "video", "video", true))).toBe(1);
    expect(videoTakeGain(take("v", "video", "video", true, { volumeDb: -6 }))).toBe(0.5);
    expect(videoTakeGain(take("v", "video", "video", true, { muted: true, volumeDb: -6 }))).toBe(0);
    expect(videoTakeGain(take("s", "start_image", "image", true))).toBe(0);
  });
});

describe("planBeat (shared by Preview Beat and the from-beats timeline layout)", () => {
  it("makes a video beat exactly as long as its trimmed video, with stems cut at the boundary", () => {
    const beat = {
      duration: 2.5,
      takes: [
        take("v1", "video", "video", true, { inPoint: 0.5, outPoint: 3.5, volumeDb: -6 }),
        take("a1", "audio", "audio", true, { asset: { mediaType: "audio", duration: 6 } }),
        take("a2", "audio_music", "audio", true, { asset: { mediaType: "audio", duration: 6 }, playPastBeat: true, volumeDb: -12 }),
      ],
    };
    const plan = planBeat(beat);
    expect(plan.visual?.id).toBe("v1");
    expect(plan.visualInPoint).toBe(0.5);
    expect(plan.visualDuration).toBe(3);
    expect(plan.beatDuration).toBe(3);
    expect(plan.visualGain).toBe(0.5);
    expect(plan.stems.map((s) => [s.take.id, s.track, s.duration, s.gain])).toEqual([
      ["a1", "A1_DIALOGUE", 3, 1],
      ["a2", "A2_MUSIC_SFX", 6, 0.25],
    ]);
  });

  it("gives an image beat its scripted duration, stretched to the first stem when that is longer", () => {
    const image = { duration: 2, takes: [take("s1", "start_image", "image", true)] };
    expect(planBeat(image).beatDuration).toBe(2);
    expect(planBeat(image).visualDuration).toBe(2);
    expect(planBeat(image).visualGain).toBe(0);

    const withStem = { duration: 2, takes: [take("s1", "start_image", "image", true), take("a1", "audio", "audio", true, { asset: { mediaType: "audio", duration: 5 } })] };
    expect(planBeat(withStem).beatDuration).toBe(5);
    expect(planBeat(withStem).visualDuration).toBe(5);
  });

  it("falls back to 3 seconds for an empty, unscripted beat", () => {
    expect(planBeat({ duration: 0, takes: [] }).beatDuration).toBe(3);
  });

  it("applies the same timing to a previewed candidate via overrides", () => {
    const beat = { duration: 2, takes: [take("s1", "start_image", "image", true), take("v9", "video", "video", false, { asset: { mediaType: "video", duration: 7 } })] };
    const previewed = planBeat(beat, { visual: beat.takes[1] });
    expect(previewed.visual?.id).toBe("v9");
    expect(previewed.beatDuration).toBe(7);
    expect(planBeat(beat, { stems: [] }).stems).toEqual([]);
  });
});

describe("timelineMatchesBeats", () => {
  const beats = [
    { duration: 4, takes: [take("v1", "video", "video", true, { muted: true }), take("a1", "audio", "audio", true)] },
    { duration: 2, takes: [take("s1", "start_image", "image", true), take("v2", "video", "video", false)] },
  ];
  const tracks = (v1Volumes: number[]) => [
    {
      trackType: "V1_MAIN_VIDEO",
      clips: [
        { assetId: "asset-v1", startTime: 0, volume: v1Volumes[0] },
        { assetId: "asset-v2", startTime: 4, volume: v1Volumes[1] },
      ],
    },
    { trackType: "A1_DIALOGUE", clips: [{ assetId: "asset-a1", startTime: 0, volume: 1 }] },
    { trackType: "A2_MUSIC_SFX", clips: [] },
  ];

  it("matches when the stored V1 / stems reflect the selections and video audio levels", () => {
    expect(timelineMatchesBeats(beats, tracks([0, 1]))).toBe(true);
  });

  it("drifts when a video's mute or dB changed, or a different visual is stored", () => {
    expect(timelineMatchesBeats(beats, tracks([1, 1]))).toBe(false);
    const stale = tracks([0, 1]);
    stale[0].clips[1].assetId = "asset-s1";
    expect(timelineMatchesBeats(beats, stale)).toBe(false);
  });
});
