import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { FIXTURES } from "../env";
import { agentHeaders, call, waitFor } from "../helpers";

import { GET as listProjects, POST as createProject } from "@/app/api/projects/route";
import { GET as getProject } from "@/app/api/projects/[id]/route";
import { POST as createVideo } from "@/app/api/projects/[id]/videos/route";
import { GET as getEvents } from "@/app/api/projects/[id]/events/route";
import { GET as getVideo, PATCH as patchVideo } from "@/app/api/videos/[id]/route";
import { POST as cloneVideo } from "@/app/api/videos/[id]/clone/route";
import { POST as importScript } from "@/app/api/videos/[id]/import-script/route";
import { POST as addBeat } from "@/app/api/videos/[id]/beats/route";
import { POST as addComment } from "@/app/api/videos/[id]/beats/[beatId]/comments/route";
import { GET as getTimeline } from "@/app/api/videos/[id]/timeline/route";
import { POST as fromBeats } from "@/app/api/videos/[id]/timeline/from-beats/route";
import { POST as triggerAssembly } from "@/app/api/videos/[id]/assembly/route";
import { GET as listAssemblies } from "@/app/api/videos/[id]/assemblies/route";
import { PATCH as patchBeat, DELETE as deleteBeat } from "@/app/api/beats/[id]/route";
import { POST as addTake } from "@/app/api/beats/[id]/takes/route";
import { PATCH as patchTake } from "@/app/api/takes/[id]/route";
import { timelineFingerprint } from "@/lib/timeline-fingerprint";
import { POST as flipTake } from "@/app/api/takes/[id]/flip/route";
import { GET as listFolders, POST as createFolder } from "@/app/api/folders/route";
import { GET as listAssets, POST as ingestAsset } from "@/app/api/assets/route";
import { GET as getAsset, PATCH as patchAsset, DELETE as deleteAsset } from "@/app/api/assets/[id]/route";
import { POST as upsertTrack } from "@/app/api/timeline/tracks/route";
import { POST as addClip } from "@/app/api/timeline/clips/route";
import { PATCH as patchClip, DELETE as deleteClip } from "@/app/api/timeline/clips/[id]/route";
import { GET as getAssembly } from "@/app/api/assembly/[id]/route";
import { POST as subscribeWebhook } from "@/app/api/webhooks/subscribe/route";
import { GET as listTags, POST as createTag } from "@/app/api/admin/tags/route";
import { GET as serveUpload, HEAD as headUpload } from "@/app/uploads/[...path]/route";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const P = (id: string, extra: Record<string, string> = {}) => ({ params: { id, ...extra } });

describe("end-to-end agent workflow (Eric's campaign journey)", () => {
  let projectId = "";
  let videoId = "";
  let beats: Any[] = [];
  let starterAsset: Any;
  let starterAsset2: Any;
  let clipAsset: Any;
  let voiceAsset: Any;
  let globalFolderId = "";

  beforeAll(async () => {
    const { status, data } = await call<Any>(createProject, "/api/projects", { json: { title: "Acme Dealer Video Ads", tags: ["acme", "meta_ads"] } });
    expect(status).toBe(201);
    expect(data.slug).toBe("acme-dealer-video-ads");
    projectId = data.id;
  });

  it("creates a video deliverable with the four default tracks", async () => {
    const { status, data } = await call<Any>(createVideo, `/api/projects/${projectId}/videos`, { params: { id: projectId }, json: { title: "Master Cut", aspectRatio: "16:9", targetDuration: 15 } });
    expect(status).toBe(201);
    videoId = data.id;
    expect(data.timelineTracks.map((t: Any) => t.trackType)).toEqual(["V1_MAIN_VIDEO", "V2_OVERLAY", "A1_DIALOGUE", "A2_MUSIC_SFX"]);
    const list = await call<Any[]>(listProjects, "/api/projects");
    expect(list.data.find((p) => p.id === projectId)?.videoCount).toBe(1);
  });

  it("auto-splits a pasted script into beats", async () => {
    const rawText = "# The Problem\nTOM: Good evening. The water has opinions.\n\nBARBARA: Experts call it spicy.\n\nTOM: Call now.";
    const { status, data } = await call<Any[]>(importScript, `/api/videos/${videoId}/import-script`, { ...P(videoId), json: { rawText } });
    expect(status).toBe(201);
    expect(data).toHaveLength(3);
    expect(data[0].title).toBe("The Problem");
    expect(data[0].character).toBe("TOM");
    expect(data[1].order).toBe(2);
    beats = data;
  });

  it("adds, reorders and deletes beats with re-indexing", async () => {
    const added = await call<Any>(addBeat, `/api/videos/${videoId}/beats`, { ...P(videoId), json: { title: "Inserted", order: 2, duration: 3 } });
    expect(added.status).toBe(201);
    expect(added.data.order).toBe(2);
    const video = await call<Any>(getVideo, `/api/videos/${videoId}`, P(videoId));
    expect(video.data.beats.map((b: Any) => b.title)).toEqual(["The Problem", "Inserted", "Beat 2", "Beat 3"]);
    const moved = await call<Any>(patchBeat, `/api/beats/${added.data.id}`, { ...P(added.data.id), method: "PATCH", json: { order: 4 } });
    expect(moved.data.order).toBe(4);
    const del = await call<Any>(deleteBeat, `/api/beats/${added.data.id}`, { ...P(added.data.id), method: "DELETE" });
    expect(del.status).toBe(200);
    const after = await call<Any>(getVideo, `/api/videos/${videoId}`, P(videoId));
    expect(after.data.beats.map((b: Any) => b.order)).toEqual([1, 2, 3]);
    beats = after.data.beats;
  });

  it("ingests assets via sourcePath into a global folder and the project, with SHA-256 dedup", async () => {
    const folder = await call<Any>(createFolder, "/api/folders", { json: { name: "Characters", projectId: null } });
    expect(folder.status).toBe(201);
    globalFolderId = folder.data.id;
    const sub = await call<Any>(createFolder, "/api/folders", { json: { name: "Acme Man", parentId: globalFolderId } });
    expect(sub.data.projectId).toBeNull();

    const starter = await call<Any>(ingestAsset, "/api/assets", { json: { sourcePath: path.join(FIXTURES, "card.png"), folderId: sub.data.id, tags: ["starter", "Character"], name: "acme_plate.png" } });
    expect(starter.status).toBe(201);
    expect(starter.data.deduplicated).toBe(false);
    starterAsset = starter.data.asset;
    expect(starterAsset.mediaType).toBe("image");
    expect(starterAsset.width).toBe(320);
    expect(starterAsset.tags).toEqual(["starter", "character"]);
    expect(starterAsset.projectId).toBeNull();
    expect(starterAsset.hash).toMatch(/^[a-f0-9]{64}$/);

    const dup = await call<Any>(ingestAsset, "/api/assets", { json: { sourcePath: path.join(FIXTURES, "card.png"), folderId: sub.data.id, tags: ["end_card"] } });
    expect(dup.status).toBe(200);
    expect(dup.data.deduplicated).toBe(true);
    expect(dup.data.asset.id).toBe(starterAsset.id);
    expect(dup.data.asset.tags).toContain("end_card");

    const projRef = await call<Any>(ingestAsset, "/api/assets", { json: { sourcePath: path.join(FIXTURES, "card.png"), projectId, tags: ["end_card"] } });
    expect(projRef.data.deduplicated).toBe(true);
    expect(projRef.data.asset.id).not.toBe(starterAsset.id);
    expect(projRef.data.asset.fileUrl).toBe(starterAsset.fileUrl);
    starterAsset2 = projRef.data.asset;

    const clip = await call<Any>(ingestAsset, "/api/assets", {
      json: {
        sourcePath: path.join(FIXTURES, "clip-a.mp4"),
        projectId,
        tags: ["video_render"],
        generatorModel: "minimax-h3-i2v",
        prompt: "A friendly Acme technician talking enthusiastically in a modern kitchen",
        seed: "982341",
      },
    });
    expect(clip.status).toBe(201);
    clipAsset = clip.data.asset;
    expect(clipAsset.mediaType).toBe("video");
    expect(clipAsset.generatorModel).toBe("minimax-h3-i2v");
    expect(clipAsset.prompt).toContain("Acme technician");
    expect(clipAsset.seed).toBe("982341");
    expect(clipAsset.sourceType).toBe("generated");
    expect(clipAsset.duration).toBeGreaterThan(1.8);

    const voice = await call<Any>(ingestAsset, "/api/assets", { json: { sourcePath: path.join(FIXTURES, "voice.mp3"), projectId, tags: ["voiceover"] } });
    expect(voice.status).toBe(201);
    voiceAsset = voice.data.asset;
    expect(voiceAsset.mediaType).toBe("audio");

    // Background proxy + waveform generation completes.
    const processed = await waitFor(async () => {
      const a = await call<Any>(getAsset, `/api/assets/${clipAsset.id}`, P(clipAsset.id));
      return a.data.proxyUrl && a.data.waveform?.length ? a.data : null;
    });
    expect(processed.waveform.length).toBeGreaterThan(10);
    const voiceReady = await waitFor(async () => {
      const a = await call<Any>(getAsset, `/api/assets/${voiceAsset.id}`, P(voiceAsset.id));
      return a.data.hasWaveform ? a.data : null;
    });
    expect(voiceReady.waveform.length).toBeGreaterThan(10);
  });

  it("rejects sourcePath outside the allowlist and non-media files", async () => {
    const outside = await call<Any>(ingestAsset, "/api/assets", { json: { sourcePath: "C:/Windows/notepad.exe" } });
    expect(outside.status).toBe(400);
    const txt = path.join(FIXTURES, "not-media.txt");
    fs.writeFileSync(txt, "hello");
    const bad = await call<Any>(ingestAsset, "/api/assets", { json: { sourcePath: txt } });
    expect(bad.status).toBe(400);
  });

  it("filters and searches the asset catalog across scopes", async () => {
    const global = await call<Any>(listAssets, "/api/assets", { query: { isGlobal: "true" } });
    expect(global.data.items.map((a: Any) => a.id)).toContain(starterAsset.id);
    expect(global.data.items.every((a: Any) => a.projectId === null)).toBe(true);
    const project = await call<Any>(listAssets, "/api/assets", { query: { projectId, mediaType: "video" } });
    expect(project.data.items.map((a: Any) => a.id)).toEqual([clipAsset.id]);
    const byTag = await call<Any>(listAssets, "/api/assets", { query: { isGlobal: "true", tags: "character" } });
    expect(byTag.data.total).toBe(1);
    const search = await call<Any>(listAssets, "/api/assets", { query: { q: "acme" } });
    expect(search.data.items.map((a: Any) => a.id)).toContain(starterAsset.id);
    const folders = await call<Any[]>(listFolders, "/api/folders", { query: { isGlobal: "true" } });
    expect(folders.data.map((f) => f.name).sort()).toEqual(["Acme Man", "Characters"]);
  });

  it("stages candidate takes, promotes one non-destructively and emits take_staged", async () => {
    const b1 = beats[0];
    const t1 = await call<Any>(addTake, `/api/beats/${b1.id}/takes`, { ...P(b1.id), json: { assetId: starterAsset.id, label: "Starter T1" } });
    expect(t1.status).toBe(201);
    expect(t1.data.tag).toBe("starter");
    expect(t1.data.isActive).toBe(true);
    const t2 = await call<Any>(addTake, `/api/beats/${b1.id}/takes`, { ...P(b1.id), json: { assetId: starterAsset2.id, label: "Starter T2 (wide)" } });
    expect(t2.data.takeNumber).toBe(2);
    expect(t2.data.isActive).toBe(false);
    const v = await call<Any>(addTake, `/api/beats/${b1.id}/takes`, { ...P(b1.id), json: { assetId: clipAsset.id } });
    expect(v.data.tag).toBe("video_render");
    expect(v.data.isActive).toBe(true); // separate group → active alongside the starter

    const promote = await call<Any>(patchTake, `/api/takes/${t2.data.id}`, { ...P(t2.data.id), method: "PATCH", json: { isActive: true, rating: "winner", feedback: "Selected as primary starter image" } });
    expect(promote.data.isActive).toBe(true);
    expect(promote.data.feedback).toBe("Selected as primary starter image");
    const video = await call<Any>(getVideo, `/api/videos/${videoId}`, P(videoId));
    const takes = video.data.beats[0].takes;
    expect(takes).toHaveLength(3);
    expect(takes.find((t: Any) => t.id === t1.data.id).isActive).toBe(false);
    expect(takes.find((t: Any) => t.id === t2.data.id).isActive).toBe(true);
    expect(takes.find((t: Any) => t.id === t2.data.id).feedback).toBe("Selected as primary starter image");
    expect(takes.find((t: Any) => t.id === v.data.id).isActive).toBe(true);
    expect(video.data.beats[0].status).toBe("prepped");

    // Voice takes for every beat and video for the rest.
    for (const b of beats) {
      await call(addTake, `/api/beats/${b.id}/takes`, { ...P(b.id), json: { assetId: voiceAsset.id } });
      if (b.id !== b1.id) await call(addTake, `/api/beats/${b.id}/takes`, { ...P(b.id), json: { assetId: clipAsset.id, inPoint: 0.5, outPoint: 1.5 } });
    }
    const usage = await call<Any>(getAsset, `/api/assets/${clipAsset.id}`, P(clipAsset.id));
    expect(usage.data.usage.videoCount).toBe(1);
    expect(usage.data.usage.takeCount).toBe(3);
  });

  it("approves and flags beats, emitting beat_approved and retake_requested for agents", async () => {
    const approved = await call<Any>(patchBeat, `/api/beats/${beats[0].id}`, { ...P(beats[0].id), method: "PATCH", json: { status: "approved" } });
    expect(approved.data.status).toBe("approved");
    const flagged = await call<Any>(addComment, `/api/videos/${videoId}/beats/${beats[2].id}/comments`, {
      params: { id: videoId, beatId: beats[2].id },
      json: { content: "Make the character look surprised and frame wider.", requestRetake: true },
      headers: { "x-agent-key": agentHeaders()["x-agent-key"], "x-agent-id": "eric" },
    });
    expect(flagged.status).toBe(201);
    const video = await call<Any>(getVideo, `/api/videos/${videoId}`, P(videoId));
    expect(video.data.beats[2].status).toBe("needs_retake");
    expect(video.data.beats[2].directorNotes).toContain("frame wider");
    expect(video.data.beats[2].comments).toHaveLength(1);

    const events = await call<Any[]>(getEvents, `/api/projects/${projectId}/events`, P(projectId));
    const types = events.data.map((e) => e.eventType);
    expect(types).toContain("retake_requested");
    expect(types).toContain("beat_approved");
    expect(types).toContain("take_staged");
    expect(types).toContain("video_created");
    const retake = events.data.find((e) => e.eventType === "retake_requested");
    expect(retake).toBeDefined();
    expect(retake!.beatId).toBe(beats[2].id);
    expect(retake!.authorName).toBe("eric");
    const filtered = await call<Any[]>(getEvents, `/api/projects/${projectId}/events`, { ...P(projectId), query: { eventType: "retake_requested" } });
    expect(filtered.data.every((e) => e.eventType === "retake_requested")).toBe(true);
  });

  it("registers an agent webhook", async () => {
    const { status, data } = await call<Any>(subscribeWebhook, "/api/webhooks/subscribe", { json: { url: "http://127.0.0.1:9/hook", events: ["retake_requested"], secret: "s3cret" } });
    expect(status).toBe(201);
    expect(data.secret).toBe("••••");
    expect(data.agentId).toBe("tiny-gary");
  });

  it("lays a video take's dB trim out as its V1 clip volume", async () => {
    const before = await call<Any>(getVideo, `/api/videos/${videoId}`, P(videoId));
    const trimmedTake = before.data.beats[2].takes.find((t: Any) => t.asset.mediaType === "video" && t.isActive);
    const patched = await call<Any>(patchTake, `/api/takes/${trimmedTake.id}`, { ...P(trimmedTake.id), method: "PATCH", json: { volumeDb: -6 } });
    expect(patched.data.volumeDb).toBe(-6);

    const laid = await call<Any>(fromBeats, `/api/videos/${videoId}/timeline/from-beats`, { ...P(videoId), json: {} });
    expect(laid.status).toBe(200);
    const v1 = laid.data.tracks.find((t: Any) => t.trackType === "V1_MAIN_VIDEO");
    expect(v1.clips.map((c: Any) => c.volume)).toEqual([1, 1, 0.5]); // -6 dB rounds to 0.5

    // Back to 0 dB; the next test re-lays the timeline from scratch.
    await call<Any>(patchTake, `/api/takes/${trimmedTake.id}`, { ...P(trimmedTake.id), method: "PATCH", json: { volumeDb: 0 } });
  });

  it("lays out active takes onto the timeline and edits clips", async () => {
    // Mute the second beat's video take: its V1 clip must be laid out silent, the others at full volume.
    const before = await call<Any>(getVideo, `/api/videos/${videoId}`, P(videoId));
    const mutedTake = before.data.beats[1].takes.find((t: Any) => t.asset.mediaType === "video");
    const muted = await call<Any>(patchTake, `/api/takes/${mutedTake.id}`, { ...P(mutedTake.id), method: "PATCH", json: { muted: true } });
    expect(muted.data.muted).toBe(true);

    const laid = await call<Any>(fromBeats, `/api/videos/${videoId}/timeline/from-beats`, { ...P(videoId), json: {} });
    expect(laid.status).toBe(200);
    expect(laid.data.placed).toBe(6); // 3 visual + 3 voice
    const v1 = laid.data.tracks.find((t: Any) => t.trackType === "V1_MAIN_VIDEO");
    const a1 = laid.data.tracks.find((t: Any) => t.trackType === "A1_DIALOGUE");
    expect(v1.clips).toHaveLength(3);
    expect(a1.clips).toHaveLength(3);
    // Video takes keep their own audio audible even though a voice stem is laid out alongside them,
    // except the take the operator muted.
    expect(v1.clips.map((c: Any) => c.asset.mediaType)).toEqual(["video", "video", "video"]);
    expect(v1.clips.map((c: Any) => c.volume)).toEqual([1, 0, 1]);

    expect(v1.clips[0].startTime).toBe(0);
    expect(v1.clips[1].startTime).toBeGreaterThan(0);
    expect(laid.data.duration).toBeGreaterThan(3);

    // Trim half a second off the second clip via PATCH, then check timeline duration shrinks accordingly.
    const clip = v1.clips[1];
    const trimmed = await call<Any>(patchClip, `/api/timeline/clips/${clip.id}`, { ...P(clip.id), method: "PATCH", json: { duration: Math.max(0.5, clip.duration - 0.5) } });
    expect(trimmed.status).toBe(200);
    expect(trimmed.data.outPoint).toBeCloseTo(trimmed.data.inPoint + trimmed.data.duration, 5);

    // Overlay + music: logo on V2, music on A2 with track volume, then adjust track settings.
    const tl = await call<Any>(getTimeline, `/api/videos/${videoId}/timeline`, P(videoId));
    const v2 = tl.data.tracks.find((t: Any) => t.trackType === "V2_OVERLAY");
    const a2 = tl.data.tracks.find((t: Any) => t.trackType === "A2_MUSIC_SFX");
    const logo = await call<Any>(addClip, "/api/timeline/clips", { json: { trackId: v2.id, assetId: starterAsset.id, startTime: 0.5, duration: 1, opacity: 0.8 } });
    expect(logo.status).toBe(201);
    const music = await call<Any>(addClip, "/api/timeline/clips", { json: { trackId: a2.id, assetId: voiceAsset.id, startTime: 0, duration: 1.5, volume: 0.3 } });
    expect(music.status).toBe(201);
    const track = await call<Any>(upsertTrack, "/api/timeline/tracks", { json: { id: a2.id, volume: 0.5, name: "Music Bed" } });
    expect(track.data.volume).toBe(0.5);
    const extra = await call<Any>(upsertTrack, "/api/timeline/tracks", { json: { videoId, trackType: "V2_OVERLAY", name: "Lower thirds" } });
    expect(extra.status).toBe(201);
    const removed = await call<Any>(deleteClip, `/api/timeline/clips/${logo.data.id}`, { ...P(logo.data.id), method: "DELETE" });
    expect(removed.status).toBe(200);
    const relogo = await call<Any>(addClip, "/api/timeline/clips", { json: { trackId: v2.id, assetId: starterAsset.id, startTime: 0.5, duration: 1 } });
    expect(relogo.status).toBe(201);
  });

  it("flips image and video takes horizontally into new candidate takes", async () => {
    const vid = await call<Any>(getVideo, `/api/videos/${videoId}`, P(videoId));
    const b = vid.data.beats[0];
    const imageTake = b.takes.find((t: Any) => t.asset.mediaType === "image" && t.isActive);
    const videoTake = b.takes.find((t: Any) => t.asset.mediaType === "video");
    for (const src of [imageTake, videoTake]) {
      const flipped = await call<Any>(flipTake, `/api/takes/${src.id}/flip`, { ...P(src.id), json: {} });
      expect(flipped.status).toBe(201);
      expect(flipped.data.beatId).toBe(b.id);
      expect(flipped.data.tag).toBe(src.tag);
      expect(flipped.data.isActive).toBe(false);
      expect(flipped.data.label).toContain("flipped");
      expect(flipped.data.asset.id).not.toBe(src.asset.id);
      expect(flipped.data.asset.mediaType).toBe(src.asset.mediaType);
      expect(flipped.data.asset.width).toBe(src.asset.width);
      expect(flipped.data.asset.height).toBe(src.asset.height);
      expect(flipped.data.asset.tags).toContain("flipped");
    }
    const after = await call<Any>(getVideo, `/api/videos/${videoId}`, P(videoId));
    expect(after.data.beats[0].takes).toHaveLength(b.takes.length + 2);
    // The flipped copies are candidates only: the original selections stay active.
    expect(after.data.beats[0].takes.find((t: Any) => t.id === imageTake.id).isActive).toBe(true);
    expect(after.data.beats[0].takes.find((t: Any) => t.id === videoTake.id).isActive).toBe(videoTake.isActive);
  });

  it("assembles a preview proxy and a master export with QA, emitting assembly_ready", async () => {
    const queued = await call<Any>(triggerAssembly, `/api/videos/${videoId}/assembly`, { ...P(videoId), json: { type: "preview_proxy" } });
    expect(queued.status).toBe(202);
    expect(queued.data.status).toBe("queued");
    const done = await waitFor(async () => {
      const j = await call<Any>(getAssembly, `/api/assembly/${queued.data.id}`, P(queued.data.id));
      return j.data.status === "completed" || j.data.status === "failed" ? j.data : null;
    }, 90000);
    expect(done.errorMsg).toBeNull();
    expect(done.status).toBe("completed");
    expect(done.progress).toBe(100);
    expect(done.outputUrl).toMatch(/^\/uploads\/renders\//);
    expect(done.qa.width).toBe(1280);
    expect(done.qa.height).toBe(720);
    expect(done.qa.syncOk).toBe(true);
    // The job records which timeline it rendered so the editor can tell a stale draft from a current one
    const tlNow = await call<Any>(getTimeline, `/api/videos/${videoId}/timeline`, P(videoId));
    expect(done.qa.timelineFingerprint).toBe(timelineFingerprint(tlNow.data.tracks));

    const master = await call<Any>(triggerAssembly, `/api/videos/${videoId}/assembly`, { ...P(videoId), json: { type: "master_export" } });
    const mdone = await waitFor(async () => {
      const j = await call<Any>(getAssembly, `/api/assembly/${master.data.id}`, P(master.data.id));
      return j.data.status === "completed" || j.data.status === "failed" ? j.data : null;
    }, 90000);
    expect(mdone.status).toBe("completed");
    expect(mdone.qa.width).toBe(1920);
    expect(mdone.qa.integratedLoudness).not.toBeNull();
    expect(mdone.qa.integratedLoudness).toBeLessThan(-8);

    const video = await call<Any>(getVideo, `/api/videos/${videoId}`, P(videoId));
    expect(video.data.status).toBe("rendered");
    const list = await call<Any[]>(listAssemblies, `/api/videos/${videoId}/assemblies`, P(videoId));
    expect(list.data).toHaveLength(2);
    const events = await call<Any[]>(getEvents, `/api/projects/${projectId}/events`, { ...P(projectId), query: { eventType: "assembly_ready" } });
    expect(events.data.length).toBe(2);

    const hub = await call<Any>(getProject, `/api/projects/${projectId}`, P(projectId));
    expect(hub.data.videos[0].latestMaster.id).toBe(master.data.id);
    expect(hub.data.videos[0].latestPreview.id).toBe(queued.data.id);
  });

  it("streams media with HTTP 206 byte ranges", async () => {
    const rel = clipAsset.fileUrl.replace("/uploads/", "").split("/");
    const full = await call(serveUpload, clipAsset.fileUrl, { params: { path: rel } });
    expect(full.status).toBe(200);
    expect(full.res.headers.get("accept-ranges")).toBe("bytes");
    const size = Number(full.res.headers.get("content-length"));
    expect(size).toBe(clipAsset.fileSize);
    await full.res.arrayBuffer();

    const part = await call(serveUpload, clipAsset.fileUrl, { params: { path: rel }, headers: { range: "bytes=100-199" } });
    expect(part.status).toBe(206);
    expect(part.res.headers.get("content-range")).toBe(`bytes 100-199/${size}`);
    expect(part.res.headers.get("content-length")).toBe("100");
    expect((await part.res.arrayBuffer()).byteLength).toBe(100);

    const tail = await call(serveUpload, clipAsset.fileUrl, { params: { path: rel }, headers: { range: "bytes=-50" } });
    expect(tail.status).toBe(206);
    expect(tail.res.headers.get("content-range")).toBe(`bytes ${size - 50}-${size - 1}/${size}`);
    await tail.res.arrayBuffer();

    const bad = await call(serveUpload, clipAsset.fileUrl, { params: { path: rel }, headers: { range: `bytes=${size + 10}-` } });
    expect(bad.status).toBe(416);

    const head = await call(headUpload, clipAsset.fileUrl, { params: { path: rel }, method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.res.headers.get("content-length")).toBe(String(size));

    const anon = await call(serveUpload, clipAsset.fileUrl, { params: { path: rel }, anonymous: true });
    expect(anon.status).toBe(401);
    const traversal = await call(serveUpload, "/uploads/x", { params: { path: ["..", "..", "package.json"] } });
    expect(traversal.status).toBe(400);
    const download = await call(serveUpload, `${clipAsset.fileUrl}?download=1`, { params: { path: rel }, headers: { range: "bytes=0-10" } });
    expect(download.res.headers.get("content-disposition")).toMatch(/^attachment/);
    await download.res.arrayBuffer();
  });

  it("clones a video with beats, takes and timeline (23-dealer loop building block)", async () => {
    const { status, data } = await call<Any>(cloneVideo, `/api/videos/${videoId}/clone`, { ...P(videoId), json: { title: "Acme - Springfield, OK" } });
    expect(status).toBe(201);
    expect(data.id).not.toBe(videoId);
    expect(data.title).toBe("Acme - Springfield, OK");
    expect(data.beats).toHaveLength(3);
    expect(data.beats[0].takes).toHaveLength(6); // 4 staged takes + the 2 flipped copies
    expect(data.timelineTracks.reduce((n: number, t: Any) => n + t.clips.length, 0)).toBeGreaterThanOrEqual(8);
    expect(data.status).toBe("draft");
    const updated = await call<Any>(patchVideo, `/api/videos/${data.id}`, { ...P(data.id), method: "PATCH", json: { status: "approved" } });
    expect(updated.data.status).toBe("approved");
  });

  it("archives and hard-deletes assets, keeping shared bytes while referenced", async () => {
    const archived = await call<Any>(deleteAsset, `/api/assets/${voiceAsset.id}`, { ...P(voiceAsset.id), method: "DELETE" });
    expect(archived.data.archived).toBe(true);
    const hidden = await call<Any>(listAssets, "/api/assets", { query: { projectId, mediaType: "audio" } });
    expect(hidden.data.items).toHaveLength(0);
    const shown = await call<Any>(listAssets, "/api/assets", { query: { projectId, mediaType: "audio", includeArchived: "true" } });
    expect(shown.data.items).toHaveLength(1);
    await call(patchAsset, `/api/assets/${voiceAsset.id}`, { ...P(voiceAsset.id), method: "PATCH", json: { isArchived: false, notes: "restored" } });

    // The project-scoped reference to card.png shares bytes with the global asset: hard-deleting it keeps the file.
    const refs = await call<Any>(listAssets, "/api/assets", { query: { projectId, mediaType: "image" } });
    const ref = refs.data.items[0];
    const gone = await call<Any>(deleteAsset, `/api/assets/${ref.id}?hard=true`, { ...P(ref.id), method: "DELETE" });
    expect(gone.data.deleted).toBe(true);
    const still = await call<Any>(getAsset, `/api/assets/${starterAsset.id}`, P(starterAsset.id));
    expect(still.status).toBe(200);
    const relPath = still.data.fileUrl.replace("/uploads/", "").split("/");
    const file = await call(serveUpload, still.data.fileUrl, { params: { path: relPath }, method: "HEAD" });
    expect(file.status).toBe(200);
  });

  it("manages admin tags", async () => {
    const tags = await call<Any[]>(listTags, "/api/admin/tags");
    expect(tags.data.some((t) => t.category === "status_tag" && t.name === "needs_retake")).toBe(true);
    const created = await call<Any>(createTag, "/api/admin/tags", { json: { category: "asset_tag", name: "QR_Code", color: "#123456" } });
    expect(created.status).toBe(201);
    expect(created.data.name).toBe("qr_code");
    const dup = await call<Any>(createTag, "/api/admin/tags", { json: { category: "asset_tag", name: "qr_code" } });
    expect(dup.status).toBe(409);
    const invalid = await call<Any>(createTag, "/api/admin/tags", { json: { category: "nope", name: "x" } });
    expect(invalid.status).toBe(400);
  });
});
