import path from "node:path";
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { buildFfmpegArgs, computeTimelineDuration, type AssemblyClip } from "@/server/assembly/graph";
import { ffmpeg, probeMedia } from "@/server/media/ffmpeg";
import { FIXTURES, TEST_ROOT } from "../env";

const base = (over: Partial<AssemblyClip>): AssemblyClip => ({
  path: path.join(FIXTURES, "clip-a.mp4"),
  kind: "video",
  hasAudio: true,
  trackType: "V1_MAIN_VIDEO",
  startTime: 0,
  duration: 2,
  inPoint: 0,
  outPoint: 2,
  volume: 1,
  opacity: 1,
  trackVolume: 1,
  trackMuted: false,
  ...over,
});

describe("computeTimelineDuration", () => {
  it("uses the furthest clip end or the fallback", () => {
    expect(computeTimelineDuration([{ startTime: 1, duration: 2 }, { startTime: 0, duration: 1 }])).toBe(3);
    expect(computeTimelineDuration([], 12)).toBe(12);
  });
});

describe("buildFfmpegArgs", () => {
  it("adds one input per clip, loops images, and mixes audible tracks only", () => {
    const clips: AssemblyClip[] = [
      base({}),
      base({ kind: "image", hasAudio: false, path: path.join(FIXTURES, "card.png"), trackType: "V2_OVERLAY", startTime: 0.5, duration: 1, opacity: 0.8 }),
      base({ kind: "audio", trackType: "A1_DIALOGUE", path: path.join(FIXTURES, "voice.mp3"), startTime: 0.25, duration: 1.5 }),
      base({ kind: "audio", trackType: "A2_MUSIC_SFX", path: path.join(FIXTURES, "voice.mp3"), trackMuted: true }),
    ];
    const args = buildFfmpegArgs({ width: 640, height: 360, fps: 30, duration: 2, clips }, { quality: "preview", outputPath: "out.mp4" });
    const joined = args.join(" ");
    expect(args.filter((a) => a === "-i")).toHaveLength(3); // muted A2 clip is dropped entirely
    expect(joined).toContain("-loop 1");
    const fc = args[args.indexOf("-filter_complex") + 1];
    expect(fc).toContain("color=c=black:s=640x360:r=30:d=2[base0]");
    expect(fc).toContain("colorchannelmixer=aa=0.8");
    expect(fc).toContain("enable='between(t,0.5,1.5)'");
    expect(fc).toContain("adelay=250:all=1");
    expect(fc).toContain("amix=inputs=2");
    expect(fc).not.toContain("loudnorm");
    expect(args).toContain("veryfast");
  });

  it("applies loudnorm and higher quality for masters, anullsrc when silent", () => {
    const clips = [base({ hasAudio: false })];
    const args = buildFfmpegArgs({ width: 1920, height: 1080, fps: 30, duration: 2, clips }, { quality: "master", outputPath: "out.mp4" });
    const fc = args[args.indexOf("-filter_complex") + 1];
    expect(fc).toContain("anullsrc=r=48000:cl=stereo:d=2[aout]");
    expect(args).toContain("medium");
    expect(args[args.indexOf("-crf") + 1]).toBe("18");
    const withAudio = buildFfmpegArgs({ width: 1920, height: 1080, fps: 30, duration: 2, clips: [base({})] }, { quality: "master", outputPath: "out.mp4" });
    expect(withAudio[withAudio.indexOf("-filter_complex") + 1]).toContain("loudnorm=I=-14");
  });

  it("renders a real multi-track composite with ffmpeg", async () => {
    const out = path.join(TEST_ROOT, "graph-render.mp4");
    const clips: AssemblyClip[] = [
      base({ duration: 1.5, outPoint: 1.5 }),
      base({ path: path.join(FIXTURES, "clip-silent.mp4"), hasAudio: false, startTime: 1.5, duration: 1, inPoint: 0.5, outPoint: 1.5 }),
      base({ kind: "image", hasAudio: false, path: path.join(FIXTURES, "card.png"), trackType: "V2_OVERLAY", startTime: 0.5, duration: 1.5, opacity: 0.9 }),
      base({ kind: "audio", trackType: "A1_DIALOGUE", path: path.join(FIXTURES, "voice.mp3"), startTime: 0.5, duration: 1.5, volume: 0.8 }),
    ];
    const duration = computeTimelineDuration(clips);
    expect(duration).toBe(2.5);
    const args = buildFfmpegArgs({ width: 320, height: 180, fps: 30, duration, clips }, { quality: "preview", outputPath: out });
    const progress: number[] = [];
    await ffmpeg(args, { onProgress: (s) => progress.push(s) });
    expect(fs.existsSync(out)).toBe(true);
    const probe = await probeMedia(out);
    expect(probe.hasVideo).toBe(true);
    expect(probe.hasAudio).toBe(true);
    expect(probe.width).toBe(320);
    expect(probe.height).toBe(180);
    expect(Math.abs((probe.duration ?? 0) - 2.5)).toBeLessThan(0.15);
    expect(progress.length).toBeGreaterThan(0);
  }, 60000);
});
