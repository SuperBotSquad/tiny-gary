import type {
  Asset,
  AssemblyJob,
  Beat,
  Comment,
  ConfigTag,
  Folder,
  NotificationEvent,
  Project,
  Take,
  TimelineClip,
  TimelineTrack,
  Video,
} from "@prisma/client";

/** JSON-serialized shape of a Prisma row (Dates become ISO strings). */
export type Serialized<T> = {
  [K in keyof T]: T[K] extends Date ? string : T[K] extends Date | null ? string | null : T[K];
};

export type AssetDTO = Serialized<Omit<Asset, "tags" | "waveformJson">> & {
  tags: string[];
  waveform: number[] | null;
  hasWaveform: boolean;
  project?: { id: string; title: string; slug: string } | null;
};

export interface AssetUsage {
  videoCount: number;
  takeCount: number;
  clipCount: number;
  videos: Array<{ id: string; title: string; projectId: string; viaTakes: number; viaClips: number }>;
}

export type AssetDetailDTO = AssetDTO & {
  usage: AssetUsage;
  folder: { id: string; name: string } | null;
  project: { id: string; title: string; slug: string } | null;
};

export type TakeDTO = Serialized<Take> & {
  asset: AssetDTO;
  volumeDb?: number | null;
  playPastBeat?: boolean;
  /** Video takes only: silence the file's own (baked-in) audio in previews and the render. */
  muted?: boolean;
};
export type CommentDTO = Serialized<Comment>;
export type BeatDTO = Serialized<Beat> & { takes: TakeDTO[]; comments: CommentDTO[] };
export type ClipDTO = Serialized<TimelineClip> & { asset: AssetDTO };
export type TrackDTO = Serialized<TimelineTrack> & { clips: ClipDTO[] };

export interface AssemblyQA {
  videoDuration: number | null;
  audioDuration: number | null;
  syncDeltaFrames: number | null;
  syncOk: boolean;
  integratedLoudness: number | null;
  truePeak: number | null;
  loudnessOk: boolean | null;
  width: number;
  height: number;
  aspectRatio: string;
  fps: number;
  /** Fingerprint of the timeline the job rendered (see lib/timeline-fingerprint). */
  timelineFingerprint?: string;
  /** True when the render was made outside the assembly engine and attached from the library. */
  external?: boolean;
  sourceAssetId?: string;
  note?: string;
}

export type AssemblyDTO = Serialized<AssemblyJob> & { qa: AssemblyQA | null };

export type VideoDTO = Serialized<Video>;

export type VideoFullDTO = VideoDTO & {
  project: { id: string; title: string; slug: string };
  beats: BeatDTO[];
  timelineTracks: TrackDTO[];
  assemblies: Serialized<AssemblyJob>[];
};

export type VideoCardDTO = VideoDTO & {
  beatCount: number;
  assemblies: Serialized<AssemblyJob>[];
  latestMaster: Serialized<AssemblyJob> | null;
  latestPreview: Serialized<AssemblyJob> | null;
  activeJob: Serialized<AssemblyJob> | null;
  fallbackPosterUrl?: string | null;
};

export type ProjectDTO = Serialized<Omit<Project, "tags">> & {
  tags: string[];
  videoCount: number;
  assetCount: number;
};

export type ProjectFullDTO = Serialized<Omit<Project, "tags">> & {
  tags: string[];
  assetCount: number;
  videos: VideoCardDTO[];
  folders: Serialized<Folder>[];
};

export type FolderDTO = Serialized<Folder> & { assetCount: number; subfolderCount: number };
export type EventDTO = Serialized<NotificationEvent> & { payload: unknown };
export type TagDTO = Serialized<ConfigTag>;

export interface TimelineDTO {
  videoId: string;
  aspectRatio: string;
  fps: number;
  targetDuration: number | null;
  duration: number;
  tracks: TrackDTO[];
  placed?: number;
}

export interface MeDTO {
  type: "human" | "agent";
  id: string;
  name: string;
  email?: string;
  googleConfigured: boolean;
}

export interface AssetListDTO {
  items: AssetDTO[];
  total: number;
}

export type TrackType = "V1_MAIN_VIDEO" | "V2_OVERLAY" | "A1_DIALOGUE" | "A2_MUSIC_SFX" | string;

export const TRACK_LABEL: Record<string, string> = {
  V1_MAIN_VIDEO: "V1",
  V2_OVERLAY: "V2",
  A1_DIALOGUE: "A1",
  A2_MUSIC_SFX: "A2",
};

export function getTrackLabel(trackType: string): string {
  if (TRACK_LABEL[trackType]) return TRACK_LABEL[trackType];
  const m = trackType.match(/^([VA][0-9]+)/i);
  if (m) return m[1].toUpperCase();
  if (trackType.startsWith("V") || trackType.toLowerCase().includes("video")) return "V+";
  return "A+";
}

export function getTrackColor(trackType: string): string {
  if (trackType === "V1_MAIN_VIDEO") return "var(--studio-v1)";
  if (trackType === "V2_OVERLAY") return "var(--studio-v2)";
  if (trackType === "A1_DIALOGUE") return "var(--studio-a1)";
  if (trackType === "A2_MUSIC_SFX") return "var(--studio-a2)";
  if (trackType.startsWith("V") || trackType.toLowerCase().includes("video")) return "#3b82f6";
  return "#10b981";
}

export function isTrackAudio(trackType: string): boolean {
  if (trackType === "A1_DIALOGUE" || trackType === "A2_MUSIC_SFX") return true;
  return trackType.startsWith("A") || trackType.toLowerCase().includes("audio");
}
