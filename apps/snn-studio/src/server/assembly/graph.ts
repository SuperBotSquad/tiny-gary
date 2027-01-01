/**
 * Pure FFmpeg filter-graph builder for timeline assembly.
 * No I/O here so it can be unit-tested in isolation.
 */

export type ClipKind = "video" | "image" | "audio";
export type TrackKind = "V1_MAIN_VIDEO" | "V2_OVERLAY" | "A1_DIALOGUE" | "A2_MUSIC_SFX" | string;

export function isVideoTrack(trackType: string): boolean {
  if (trackType === "V1_MAIN_VIDEO" || trackType === "V2_OVERLAY") return true;
  return trackType.startsWith("V") || trackType.toLowerCase().includes("video");
}

export function isAudioTrack(trackType: string): boolean {
  if (trackType === "A1_DIALOGUE" || trackType === "A2_MUSIC_SFX") return true;
  return trackType.startsWith("A") || trackType.toLowerCase().includes("audio");
}

export function getTrackRank(trackType: string): number {
  if (trackType === "V1_MAIN_VIDEO") return 1;
  if (trackType === "V2_OVERLAY") return 2;
  const m = trackType.match(/^V([0-9]+)/i);
  if (m) return parseInt(m[1], 10);
  return 99;
}

export interface AssemblyClip {
  /** Absolute path of the source media. */
  path: string;
  kind: ClipKind;
  hasAudio: boolean;
  trackType: TrackKind;
  startTime: number;
  duration: number;
  inPoint: number;
  outPoint: number;
  volume: number;
  opacity: number;
  trackVolume: number;
  trackMuted: boolean;
}

export interface AssemblyManifest {
  width: number;
  height: number;
  fps: number;
  /** Total output duration in seconds. */
  duration: number;
  clips: AssemblyClip[];
}

export interface AssemblyOptions {
  quality: "preview" | "master";
  outputPath: string;
  /** Apply EBU R128 loudness normalization (-14 LUFS). Default: master only. */
  loudnorm?: boolean;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function computeTimelineDuration(clips: Array<{ startTime: number; duration: number }>, fallback = 0): number {
  const end = clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);
  return r3(Math.max(end, fallback));
}

export function buildFfmpegArgs(manifest: AssemblyManifest, opts: AssemblyOptions): string[] {
  const { width: W, height: H, fps, duration } = manifest;
  const loudnorm = opts.loudnorm ?? opts.quality === "master";
  const args: string[] = ["-y", "-hide_banner", "-loglevel", "error", "-nostats"];
  const filters: string[] = [];

  // Order: V1 base clips first, then V2, V3, etc., sorted by rank then startTime.
  const visual = manifest.clips
    .filter((c) => isVideoTrack(c.trackType) && c.kind !== "audio")
    .sort((a, b) => {
      const rA = getTrackRank(a.trackType);
      const rB = getTrackRank(b.trackType);
      return rA === rB ? a.startTime - b.startTime : rA - rB;
    });
  const audible = manifest.clips.filter(
    (c) =>
      !c.trackMuted &&
      c.volume > 0 &&
      c.trackVolume > 0 &&
      c.hasAudio &&
      (isAudioTrack(c.trackType) || isVideoTrack(c.trackType)),
  );

  // One ffmpeg input per clip (a source may be used by several clips).
  const inputs: AssemblyClip[] = [];
  const inputIndex = new Map<AssemblyClip, number>();
  const addInput = (clip: AssemblyClip) => {
    if (inputIndex.has(clip)) return inputIndex.get(clip)!;
    const idx = inputs.length;
    inputs.push(clip);
    inputIndex.set(clip, idx);
    if (clip.kind === "image") {
      args.push("-loop", "1", "-framerate", String(fps), "-t", String(r3(clip.duration)), "-i", clip.path);
    } else {
      args.push("-threads", "1", "-i", clip.path);
    }
    return idx;
  };

  // --- Video ---------------------------------------------------------------
  // Separate V1 sequential main clips from upper overlay tracks (V2+)
  const v1Clips = visual
    .filter((c) => c.trackType === "V1_MAIN_VIDEO" || getTrackRank(c.trackType) === 1)
    .sort((a, b) => a.startTime - b.startTime);
  const overlayClips = visual.filter((c) => c.trackType !== "V1_MAIN_VIDEO" && getTrackRank(c.trackType) !== 1);

  let baseLabel = "base0";
  if (v1Clips.length === 0 || overlayClips.length > 0) {
    filters.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${r3(duration)}[base0]`);
  }

  if (v1Clips.length > 0) {
    const v1Segments: string[] = [];
    let curTime = 0;
    let gapCount = 0;

    v1Clips.forEach((clip, idx) => {
      const clipStart = r3(clip.startTime);
      const clipDur = r3(clip.duration);
      // Insert black filler if there is a gap before this clip
      if (clipStart > curTime + 0.005) {
        const gapDur = r3(clipStart - curTime);
        const gapLabel = `v1_gap${gapCount++}`;
        filters.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${gapDur},format=yuv420p[${gapLabel}]`);
        v1Segments.push(`[${gapLabel}]`);
        curTime = clipStart;
      }

      const inIdx = addInput(clip);
      const chain: string[] = [];
      if (clip.kind === "image") {
        chain.push(`trim=start=0:end=${clipDur}`);
      } else {
        chain.push(`trim=start=${r3(clip.inPoint)}:end=${r3(clip.inPoint + clip.duration)}`);
      }
      chain.push(
        "setpts=PTS-STARTPTS",
        `fps=${fps}`,
        `scale=${W}:${H}:force_original_aspect_ratio=decrease:force_divisible_by=2`,
        `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black`,
        "format=yuv420p",
      );
      const segLabel = `v1_seg${idx}`;
      filters.push(`[${inIdx}:v]${chain.join(",")}[${segLabel}]`);
      v1Segments.push(`[${segLabel}]`);
      curTime = r3(curTime + clipDur);
    });

    // If total V1 clips don't cover full duration, fill remainder
    if (r3(duration) > curTime + 0.005) {
      const remainderDur = r3(duration - curTime);
      const gapLabel = `v1_gap${gapCount++}`;
      filters.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${remainderDur},format=yuv420p[${gapLabel}]`);
      v1Segments.push(`[${gapLabel}]`);
    }

    if (v1Segments.length === 1) {
      if (overlayClips.length > 0) {
        filters.push(`[base0]${v1Segments[0]}overlay=x=0:y=0:eof_action=pass[base1]`);
        baseLabel = "base1";
      } else {
        baseLabel = v1Segments[0].replace(/^\[|\]$/g, "");
      }
    } else {
      // Concat all V1 segments sequentially (O(1) frame memory instead of O(N))
      filters.push(`${v1Segments.join("")}concat=n=${v1Segments.length}:v=1:a=0[v1_concat]`);
      if (overlayClips.length > 0) {
        filters.push(`[base0][v1_concat]overlay=x=0:y=0:eof_action=pass[base1]`);
        baseLabel = "base1";
      } else {
        baseLabel = "v1_concat";
      }
    }
  }

  // Any non-V1 overlay clips (V2_OVERLAY, titles, graphics) layered on top
  overlayClips.forEach((clip, k) => {
    const i = addInput(clip);
    const start = r3(clip.startTime);
    const end = r3(clip.startTime + clip.duration);
    const chain: string[] = [];
    if (clip.kind === "image") {
      chain.push(`trim=start=0:end=${r3(clip.duration)}`);
    } else {
      chain.push(`trim=start=${r3(clip.inPoint)}:end=${r3(clip.inPoint + clip.duration)}`);
    }
    chain.push(
      "setpts=PTS-STARTPTS",
      `fps=${fps}`,
      `scale='min(${W},iw)':'min(${H},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
      "format=yuva420p",
    );
    if (clip.opacity < 1) chain.push(`colorchannelmixer=aa=${r3(Math.max(0, clip.opacity))}`);
    chain.push(`setpts=PTS+${start}/TB`);
    const overlayLabel = `ov${k}`;
    filters.push(`[${i}:v]${chain.join(",")}[${overlayLabel}]`);
    const next = `base_ov${k + 1}`;
    filters.push(
      `[${baseLabel}][${overlayLabel}]overlay=x=(W-w)/2:y=(H-h)/2:eof_action=pass:enable='between(t,${start},${end})'[${next}]`,
    );
    baseLabel = next;
  });

  filters.push(`[${baseLabel}]format=yuv420p[vout]`);

  // --- Audio ---------------------------------------------------------------
  const audioLabels: string[] = [];
  audible.forEach((clip, k) => {
    const i = addInput(clip);
    const gain = r3(clip.volume * clip.trackVolume);
    const delayMs = Math.round(clip.startTime * 1000);
    const chain = [
      `atrim=start=${r3(clip.inPoint)}:end=${r3(clip.inPoint + clip.duration)}`,
      "asetpts=PTS-STARTPTS",
      "aresample=48000",
      "aformat=sample_fmts=fltp:channel_layouts=stereo",
      `volume=${gain}`,
      `adelay=${delayMs}:all=1`,
    ];
    filters.push(`[${i}:a]${chain.join(",")}[a${k}]`);
    audioLabels.push(`[a${k}]`);
  });

  // apad must have an end: unbounded, ffmpeg can deadlock on short clips and the render never finishes.
  const tail = loudnorm ? ",loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000" : "";
  if (audioLabels.length === 0) {
    filters.push(`anullsrc=r=48000:cl=stereo:d=${r3(duration)}[aout]`);
  } else if (audioLabels.length === 1) {
    filters.push(`${audioLabels[0]}apad=whole_dur=${r3(duration)},atrim=0:${r3(duration)}${tail}[aout]`);
  } else {
    filters.push(
      `${audioLabels.join("")}amix=inputs=${audioLabels.length}:duration=longest:normalize=0,apad=whole_dur=${r3(duration)},atrim=0:${r3(duration)}${tail}[aout]`,
    );
  }

  args.push("-filter_complex", filters.join(";"));
  args.push("-map", "[vout]", "-map", "[aout]");
  args.push(
    "-c:v",
    "libx264",
    "-preset",
    opts.quality === "master" ? "medium" : "veryfast",
    "-crf",
    opts.quality === "master" ? "18" : "23",
    "-pix_fmt",
    "yuv420p",
    "-r",
    String(fps),
    "-c:a",
    "aac",
    "-b:a",
    opts.quality === "master" ? "256k" : "160k",
    "-ar",
    "48000",
    "-ac",
    "2",
    "-movflags",
    "+faststart",
    "-t",
    String(r3(duration)),
    "-progress",
    "pipe:1",
    opts.outputPath,
  );
  return args;
}
