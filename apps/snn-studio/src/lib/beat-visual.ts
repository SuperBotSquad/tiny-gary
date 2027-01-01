/**
 * ONE set of rules for what a beat plays, shared by the server and the browser.
 *
 * Consumers:
 *  - the beat card stage, Preview Beat (`BeatPlayer`) and the Theater dialog (browser)
 *  - `layoutFromBeats` on the server, which builds the timeline that Preview Whole Video and the
 *    FFmpeg render play
 *  - the editor's "is the stored timeline still in sync with the beats?" check
 *
 * Everything that decides *which* takes play, *how long* a beat lasts and *how loud* each take is
 * goes through `planBeat`. If Preview Beat and Preview Whole Video ever disagree, the bug is in a
 * caller that stopped using the plan, not in two copies of the rules.
 */
export type TakeCategory = "start_image" | "stop_image" | "video" | "audio" | "reference";

export interface TakeLike {
  isActive: boolean;
  tag?: string | null;
  label?: string | null;
  asset: { mediaType: string; name?: string | null; duration?: number | null };
}

/** Everything the plan needs beyond the category: trims, gain, mute and the asset reference. */
export interface PlanTakeLike extends TakeLike {
  assetId?: string;
  inPoint?: number | null;
  outPoint?: number | null;
  volumeDb?: number | null;
  playPastBeat?: boolean | null;
  muted?: boolean | null;
}

/** Which drawer / role a take belongs to. The same classification drives the card and the timeline. */
export function getTakeCategory(t: TakeLike): TakeCategory {
  const tag = (t.tag ?? "").toLowerCase();
  if (tag === "reference" || tag.startsWith("ref")) return "reference";
  if (t.tag === "stop_image") return "stop_image";
  if (t.asset.mediaType === "audio" || tag === "audio" || tag === "audio_voice" || tag === "audio_music" || tag === "audio_foley") {
    return "audio";
  }
  if (t.asset.mediaType === "video" || tag === "video" || tag === "video_render") return "video";
  const name = `${t.asset.name ?? ""} ${t.label ?? ""}`.toLowerCase();
  if (name.includes("stop") || name.includes("end_frame") || name.includes("end frame")) return "stop_image";
  return "start_image";
}

export function isReferenceLike(t: TakeLike): boolean {
  return getTakeCategory(t) === "reference";
}

export function isVideoTake(t: TakeLike): boolean {
  return getTakeCategory(t) === "video";
}

export function isStartImageTake(t: TakeLike): boolean {
  return getTakeCategory(t) === "start_image";
}

export function isStopImageTake(t: TakeLike): boolean {
  return getTakeCategory(t) === "stop_image";
}

/** An audio take that is played as a stem. Voice-cloning samples sit in the audio drawer but never play. */
export function isAudioStemTake(t: TakeLike): boolean {
  if (getTakeCategory(t) !== "audio") return false;
  const label = (t.label ?? "").toLowerCase();
  return !label.includes("voice reference") && !label.includes("vocal ref");
}

/**
 * The take a category plays: the active one, else the first candidate (takes arrive ordered by
 * takeNumber). This is exactly what the beat card puts on its stage for that drawer.
 */
export function resolveCategory<T extends TakeLike>(takes: T[], category: TakeCategory): T | null {
  const candidates = takes.filter((t) => getTakeCategory(t) === category);
  return candidates.find((t) => t.isActive) ?? candidates[0] ?? null;
}

/**
 * The visual a beat plays. A beat that has any video take is a video beat: the active video, else
 * the first video candidate. The start image (active, else first) plays only when the beat has no
 * video at all, so an unprepped beat still shows something instead of black.
 */
export function resolveBeatVisual<T extends TakeLike>(takes: T[]): T | null {
  return resolveCategory(takes, "video") ?? resolveCategory(takes, "start_image");
}

/** Active audio stems only, in take order. The first one lands on A1, the rest on A2. */
export function resolveBeatAudio<T extends TakeLike>(takes: T[]): T[] {
  return takes.filter((t) => t.isActive && isAudioStemTake(t));
}

/** Decibels to a linear gain multiplier, rounded to 2 places (what the timeline clip stores). */
export function dbToGain(db: number | null | undefined): number {
  const gain = Math.pow(10, (db ?? 0) / 20);
  return Math.round(Math.max(0, Math.min(4, gain)) * 100) / 100;
}

/**
 * The V1 clip volume a video take lays out with: its own (baked-in) audio trimmed by `volumeDb`,
 * or 0 when `muted`. Images carry no audio.
 */
export function videoTakeGain(take: { muted?: boolean | null; volumeDb?: number | null; asset: { mediaType: string } }): number {
  if (take.asset.mediaType !== "video" || take.muted) return 0;
  return dbToGain(take.volumeDb);
}

/**
 * Seconds a take occupies: its trim (`outPoint - inPoint`), else the file's duration. Images have
 * no length of their own and take the beat's scripted duration.
 */
export function takeSpan(take: PlanTakeLike, scriptedDuration: number): number {
  if (take.asset.mediaType === "image") return Math.max(0.1, scriptedDuration);
  const inPoint = take.inPoint ?? 0;
  const out = take.outPoint ?? take.asset.duration ?? scriptedDuration;
  return Math.max(0.1, out - inPoint || scriptedDuration);
}

export interface BeatPlanStem<T> {
  take: T;
  track: "A1_DIALOGUE" | "A2_MUSIC_SFX";
  inPoint: number;
  /** Seconds the stem plays: cut at the beat boundary unless `playPastBeat`. */
  duration: number;
  /** Linear gain from the take's `volumeDb`. Browsers cap playback at 1; the render applies it fully. */
  gain: number;
}

export interface BeatPlan<T> {
  visual: T | null;
  visualInPoint: number;
  /** Seconds the visual occupies on V1 (the trimmed video, or the whole beat for an image). */
  visualDuration: number;
  /** V1 clip volume: the video's own audio after mute / dB, 0 for images. */
  visualGain: number;
  /** How long the beat lasts: exactly its (trimmed) video, else the scripted duration stretched to the first stem. */
  beatDuration: number;
  stems: BeatPlanStem<T>[];
}

/**
 * The single source of truth for how a beat plays. `overrides` let the beat card preview an
 * unselected candidate with the same timing and gain rules the timeline would apply to it.
 */
export function planBeat<T extends PlanTakeLike>(
  beat: { duration: number; takes: T[] },
  overrides?: { visual?: T | null; stems?: T[] },
): BeatPlan<T> {
  const visual = overrides?.visual !== undefined ? overrides.visual : resolveBeatVisual(beat.takes);
  const stemTakes = overrides?.stems ?? resolveBeatAudio(beat.takes);
  const scripted = beat.duration > 0 ? beat.duration : 0;

  const videoDuration = visual && visual.asset.mediaType === "video" ? takeSpan(visual, scripted) : 0;
  const primaryStemDuration = stemTakes[0] ? takeSpan(stemTakes[0], scripted) : 0;
  const beatDuration = videoDuration > 0 ? videoDuration : Math.max(primaryStemDuration, scripted) || 3;

  const stems: BeatPlanStem<T>[] = stemTakes.map((take, idx) => {
    const natural = takeSpan(take, scripted);
    return {
      take,
      track: idx === 0 ? "A1_DIALOGUE" : "A2_MUSIC_SFX",
      inPoint: take.inPoint ?? 0,
      duration: take.playPastBeat ? natural : Math.min(natural, beatDuration),
      gain: dbToGain(take.volumeDb),
    };
  });

  return {
    visual,
    visualInPoint: visual?.inPoint ?? 0,
    visualDuration: visual ? (visual.asset.mediaType === "video" ? videoDuration : beatDuration) : 0,
    visualGain: visual ? videoTakeGain(visual) : 0,
    beatDuration,
    stems,
  };
}

export interface TimelineClipLike {
  assetId: string;
  startTime: number;
  volume: number;
}
export interface TimelineTrackLike {
  trackType: string;
  clips: TimelineClipLike[];
}
export interface LayoutTakeLike extends PlanTakeLike {
  assetId: string;
}

/**
 * True when the stored V1 / A1 / A2 contents match what `from-beats` would produce from the current
 * beat selections: same visual assets in order, same video audio level (mute / dB), same set of stems.
 * Trims, overlays on V2 and stem gain changes are deliberately ignored so manual Filmstrip tweaks survive.
 */
export function timelineMatchesBeats<T extends LayoutTakeLike>(
  beats: Array<{ duration: number; takes: T[] }>,
  tracks: TimelineTrackLike[],
): boolean {
  const clipsOf = (type: string) =>
    tracks
      .find((t) => t.trackType === type)
      ?.clips.slice()
      .sort((a, b) => a.startTime - b.startTime) ?? [];

  const expectedV1: string[] = [];
  const expectedAudio: string[] = [];
  for (const beat of beats) {
    const plan = planBeat(beat);
    if (plan.visual) expectedV1.push(`${plan.visual.assetId}:${plan.visualGain}`);
    for (const stem of plan.stems) expectedAudio.push(stem.take.assetId);
  }
  const actualV1 = clipsOf("V1_MAIN_VIDEO").map((c) => `${c.assetId}:${Math.round(c.volume * 100) / 100}`);
  const actualAudio = [...clipsOf("A1_DIALOGUE"), ...clipsOf("A2_MUSIC_SFX")].map((c) => c.assetId);

  const same = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);
  return same(expectedV1, actualV1) && same([...expectedAudio].sort(), [...actualAudio].sort());
}
