import { spawn } from "node:child_process";
import { env } from "@/server/env";

export interface RunResult {
  stdout: string;
  stderr: string;
  code: number;
}

export interface RunOptions {
  /** Receives out_time (seconds) parsed from `-progress pipe:1` output. */
  onProgress?: (seconds: number) => void;
  /** Collect stdout as a binary Buffer instead of text. */
  binaryStdout?: boolean;
  timeoutMs?: number;
}

export async function runBinary(bin: string, args: string[], opts: RunOptions = {}): Promise<RunResult & { buffer?: Buffer }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const outChunks: Buffer[] = [];
    let stdoutText = "";
    let stderr = "";
    let pending = "";
    let killed = false;
    const timer = opts.timeoutMs
      ? setTimeout(() => {
          killed = true;
          child.kill();
        }, opts.timeoutMs)
      : null;

    child.stdout.on("data", (chunk: Buffer) => {
      if (opts.binaryStdout) {
        outChunks.push(chunk);
        return;
      }
      const text = chunk.toString("utf8");
      stdoutText += text;
      if (opts.onProgress) {
        pending += text;
        const lines = pending.split(/\r?\n/);
        pending = lines.pop() ?? "";
        for (const line of lines) {
          const m = /^out_time_us=(\d+)/.exec(line) ?? /^out_time_ms=(\d+)/.exec(line);
          if (m) opts.onProgress(Number(m[1]) / 1_000_000);
        }
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
    });
    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      reject(new Error(`Failed to start ${bin}: ${err.message}`));
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      const result: RunResult & { buffer?: Buffer } = { stdout: stdoutText, stderr, code: code ?? -1 };
      if (opts.binaryStdout) result.buffer = Buffer.concat(outChunks);
      if (killed) return reject(new Error(`${bin} timed out`));
      if ((code ?? -1) !== 0) {
        return reject(new Error(`${bin} exited with code ${code}: ${stderr.trim().split("\n").slice(-6).join("\n")}`));
      }
      resolve(result);
    });
  });
}

export const ffmpeg = (args: string[], opts?: RunOptions) => runBinary(env.ffmpeg, args, opts);
export const ffprobe = (args: string[], opts?: RunOptions) => runBinary(env.ffprobe, args, opts);

export interface ProbeResult {
  duration: number | null;
  width: number | null;
  height: number | null;
  hasVideo: boolean;
  hasAudio: boolean;
  /** True when the only "video" stream is a still image (png/mjpeg attached pic). */
  isImage: boolean;
  formatName: string;
  videoCodec: string | null;
  audioCodec: string | null;
  fps: number | null;
}

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  duration?: string;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  disposition?: { attached_pic?: number };
  nb_frames?: string;
}

interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: { duration?: string; format_name?: string };
}

const IMAGE_CODECS = new Set(["png", "mjpeg", "bmp", "webp", "gif", "tiff", "ppm", "jpeg2000"]);
const IMAGE_FORMATS = new Set(["image2", "png_pipe", "jpeg_pipe", "webp_pipe", "bmp_pipe", "gif", "tiff_pipe"]);

function parseRate(rate?: string): number | null {
  if (!rate) return null;
  const [n, d] = rate.split("/").map(Number);
  if (!n || !d) return null;
  return n / d;
}

export async function probeMedia(filePath: string): Promise<ProbeResult> {
  const { stdout } = await ffprobe([
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);
  const data = JSON.parse(stdout) as FfprobeOutput;
  const streams = data.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video");
  const audio = streams.find((s) => s.codec_type === "audio");
  const formatName = data.format?.format_name ?? "";
  const formatFirst = formatName.split(",")[0];
  const isImage =
    Boolean(video) &&
    !audio &&
    (IMAGE_FORMATS.has(formatFirst) ||
      IMAGE_CODECS.has(video?.codec_name ?? "") ||
      (video?.nb_frames === "1" && !data.format?.duration));
  const durRaw = data.format?.duration ?? video?.duration ?? audio?.duration;
  const duration = durRaw && Number.isFinite(Number(durRaw)) ? Number(durRaw) : null;
  return {
    duration: isImage ? null : duration,
    width: video?.width ?? null,
    height: video?.height ?? null,
    hasVideo: Boolean(video),
    hasAudio: Boolean(audio),
    isImage,
    formatName,
    videoCodec: video?.codec_name ?? null,
    audioCodec: audio?.codec_name ?? null,
    fps: isImage ? null : parseRate(video?.avg_frame_rate) ?? parseRate(video?.r_frame_rate),
  };
}

/** Transcode a video to a lightweight 720p H.264 proxy conformed to 30 fps / 48 kHz stereo AAC. */
export async function makeVideoProxy(
  src: string,
  dest: string,
  hasAudio: boolean,
  onProgress?: (seconds: number) => void,
): Promise<void> {
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostats",
    "-i",
    src,
    "-vf",
    "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "26",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
  ];
  if (hasAudio) args.push("-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2");
  else args.push("-an");
  args.push("-progress", "pipe:1", dest);
  await ffmpeg(args, { onProgress });
}

/** Grab a single JPEG poster frame (scaled to 640px wide) from a video. */
export async function makeThumbnail(src: string, dest: string, duration: number | null): Promise<void> {
  const at = duration && duration > 2 ? Math.min(1, duration * 0.1) : 0;
  await ffmpeg([
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-ss",
    String(at),
    "-i",
    src,
    "-frames:v",
    "1",
    "-vf",
    "scale=640:-2",
    "-q:v",
    "4",
    dest,
  ]);
}

/** Decode audio to 8 kHz mono PCM and reduce to N peak values in 0..1. */
export async function makeWaveformPeaks(src: string, buckets = 400): Promise<number[]> {
  const { buffer } = await ffmpeg(
    ["-hide_banner", "-loglevel", "error", "-i", src, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
    { binaryStdout: true },
  );
  if (!buffer || buffer.length < 2) return [];
  const samples = buffer.length >> 1;
  const n = Math.max(1, Math.min(buckets, samples));
  const per = samples / n;
  const peaks: number[] = new Array(n).fill(0);
  for (let b = 0; b < n; b++) {
    const start = Math.floor(b * per);
    const end = Math.min(samples, Math.floor((b + 1) * per));
    let max = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(buffer.readInt16LE(i * 2));
      if (v > max) max = v;
    }
    peaks[b] = Math.round((max / 32768) * 1000) / 1000;
  }
  return peaks;
}

/** Measure integrated loudness (LUFS) and true peak (dBTP) via ebur128. */
export async function measureLoudness(src: string): Promise<{ integrated: number | null; truePeak: number | null; lra: number | null }> {
  let stderr = "";
  try {
    const res = await ffmpeg([
      "-hide_banner",
      "-nostats",
      "-i",
      src,
      "-vn",
      "-af",
      "ebur128=peak=true",
      "-f",
      "null",
      "-",
    ]);
    stderr = res.stderr;
  } catch (err) {
    stderr = (err as Error).message;
  }
  const summary = stderr.slice(stderr.lastIndexOf("Summary:"));
  const i = /I:\s*(-?[\d.]+)\s*LUFS/.exec(summary);
  const lra = /LRA:\s*(-?[\d.]+)\s*LU/.exec(summary);
  const tp = /Peak:\s*(-?[\d.]+)\s*dBFS/.exec(summary);
  return {
    integrated: i ? Number(i[1]) : null,
    lra: lra ? Number(lra[1]) : null,
    truePeak: tp ? Number(tp[1]) : null,
  };
}

export async function streamDurations(src: string): Promise<{ video: number | null; audio: number | null }> {
  const { stdout } = await ffprobe([
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_streams",
    "-show_format",
    src,
  ]);
  const data = JSON.parse(stdout) as FfprobeOutput;
  const pick = (type: string) => {
    const s = data.streams?.find((x) => x.codec_type === type);
    const d = s?.duration ?? data.format?.duration;
    return d ? Number(d) : null;
  };
  return { video: pick("video"), audio: pick("audio") };
}
