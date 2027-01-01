import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FIXTURES } from "../env";
import { agentHeaders, call } from "../helpers";

import { POST as createProject } from "@/app/api/projects/route";
import { DELETE as deleteProject } from "@/app/api/projects/[id]/route";
import { POST as createVideo } from "@/app/api/projects/[id]/videos/route";
import { GET as getVideo, PATCH as patchVideo } from "@/app/api/videos/[id]/route";
import { POST as addBeat } from "@/app/api/videos/[id]/beats/route";
import { PATCH as patchBeat } from "@/app/api/beats/[id]/route";
import { POST as addTake } from "@/app/api/beats/[id]/takes/route";
import { POST as addComment } from "@/app/api/videos/[id]/beats/[beatId]/comments/route";
import { GET as listAssemblies, POST as attachAssembly } from "@/app/api/videos/[id]/assemblies/route";
import { DELETE as deleteAssembly } from "@/app/api/assembly/[id]/route";
import { GET as listAssets, POST as ingestAsset } from "@/app/api/assets/route";
import { GET as getAsset } from "@/app/api/assets/[id]/route";
import { resolveUploadPath } from "@/server/media/storage";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const P = (id: string) => ({ params: { id } });

/** Upload a fixture the way a remote agent must: multipart bytes, never a server-side path. */
async function upload(file: string, fields: Record<string, string>) {
  const form = new FormData();
  form.set("file", new File([fs.readFileSync(path.join(FIXTURES, file))], file));
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return call<Any>(ingestAsset, "/api/assets", { body: form, headers: agentHeaders() });
}

describe("agent/UI parity additions", () => {
  it("gives every video lifecycle status its own value, including done", async () => {
    const project = await call<Any>(createProject, "/api/projects", { json: { title: "Parity Statuses" } });
    const video = await call<Any>(createVideo, `/api/projects/${project.data.id}/videos`, { ...P(project.data.id), json: { title: "Cut A" } });
    for (const status of ["done", "published", "archived", "dead", "draft"]) {
      const r = await call<Any>(patchVideo, `/api/videos/${video.data.id}`, { ...P(video.data.id), method: "PATCH", json: { status } });
      expect(r.status, JSON.stringify(r.data)).toBe(200);
      expect(r.data.status).toBe(status);
    }
  });

  it("records an edit recipe on a multipart upload and finds the file again by hash", async () => {
    const project = await call<Any>(createProject, "/api/projects", { json: { title: "Parity Recipe" } });
    const projectId = project.data.id as string;
    const res = await upload("clip-silent.mp4", {
      projectId,
      name: "beat3_trimmed.mp4",
      sourceType: "edited",
      generatorModel: "ffmpeg",
      inputAssetIds: JSON.stringify(["source-asset-id"]),
      paramsJson: JSON.stringify({ steps: [{ tool: "ffmpeg", op: "trim", args: "-ss 0.5 -t 1.0" }] }),
      tags: JSON.stringify(["video_render"]),
    });
    expect(res.status, JSON.stringify(res.data)).toBe(201);
    expect(res.data.asset.sourceType).toBe("edited");
    expect(JSON.parse(res.data.asset.paramsJson).steps[0].op).toBe("trim");

    const hash = createHash("sha256").update(fs.readFileSync(path.join(FIXTURES, "clip-silent.mp4"))).digest("hex");
    const found = await call<Any>(listAssets, "/api/assets", { query: { hash, scope: "all" } });
    expect(found.data.items.map((a: Any) => a.id)).toContain(res.data.asset.id);

    const edited = await call<Any>(listAssets, "/api/assets", { query: { projectId, sourceType: "edited" } });
    expect(edited.data.total).toBe(1);

    const missing = await call<Any>(listAssets, "/api/assets", { query: { hash: "0".repeat(64), scope: "all" } });
    expect(missing.data.total).toBe(0);
    const bad = await call<Any>(listAssets, "/api/assets", { query: { hash: "not-a-hash" } });
    expect(bad.status).toBe(400);
  });

  it("attaches a library asset as a render, then detaches it without touching the asset", async () => {
    const project = await call<Any>(createProject, "/api/projects", { json: { title: "Parity Renders" } });
    const projectId = project.data.id as string;
    const video = await call<Any>(createVideo, `/api/projects/${projectId}/videos`, { ...P(projectId), json: { title: "Captioned Cut" } });
    const videoId = video.data.id as string;
    const cut = await upload("clip-a.mp4", { projectId, name: "final_captioned.mp4" });
    const still = await upload("card.png", { projectId });

    const notVideo = await call<Any>(attachAssembly, `/api/videos/${videoId}/assemblies`, { ...P(videoId), json: { assetId: still.data.asset.id, type: "master_export" } });
    expect(notVideo.status).toBe(400);

    const attached = await call<Any>(attachAssembly, `/api/videos/${videoId}/assemblies`, {
      ...P(videoId),
      json: { assetId: cut.data.asset.id, type: "master_export", note: "captions burned in outside the engine" },
    });
    expect(attached.status, JSON.stringify(attached.data)).toBe(201);
    expect(attached.data.status).toBe("completed");
    expect(attached.data.outputUrl).toBe(cut.data.asset.fileUrl);
    expect(attached.data.qa.external).toBe(true);
    expect(attached.data.qa.sourceAssetId).toBe(cut.data.asset.id);
    expect(typeof attached.data.qa.integratedLoudness).toBe("number");

    const list = await call<Any[]>(listAssemblies, `/api/videos/${videoId}/assemblies`, P(videoId));
    expect(list.data.map((j) => j.id)).toContain(attached.data.id);

    const removed = await call<Any>(deleteAssembly, `/api/assembly/${attached.data.id}`, { ...P(attached.data.id), method: "DELETE" });
    expect(removed.status).toBe(200);
    const after = await call<Any[]>(listAssemblies, `/api/videos/${videoId}/assemblies`, P(videoId));
    expect(after.data).toHaveLength(0);

    // The attached asset and its file survive the detach.
    const asset = await call<Any>(getAsset, `/api/assets/${cut.data.asset.id}`, P(cut.data.asset.id));
    expect(asset.status).toBe(200);
    expect(fs.existsSync(resolveUploadPath(cut.data.asset.fileUrl)!)).toBe(true);
  });

  it("removes a deleted project's media from disk unless another catalog entry still uses it", async () => {
    const keep = await call<Any>(createProject, "/api/projects", { json: { title: "Parity Keeper" } });
    const doomed = await call<Any>(createProject, "/api/projects", { json: { title: "Parity Doomed" } });
    const shared = await upload("voice.mp3", { projectId: keep.data.id });
    const sharedRef = await upload("voice.mp3", { projectId: doomed.data.id });
    expect(sharedRef.data.asset.fileUrl).toBe(shared.data.asset.fileUrl);

    // A file only the doomed project owns.
    const unique = path.join(FIXTURES, "doomed-only.png");
    fs.writeFileSync(unique, fs.readFileSync(path.join(FIXTURES, "card.png")));
    fs.appendFileSync(unique, Buffer.from("parity-doomed"));
    const form = new FormData();
    form.set("file", new File([fs.readFileSync(unique)], "doomed-only.png"));
    form.set("projectId", doomed.data.id);
    const own = await call<Any>(ingestAsset, "/api/assets", { body: form, headers: agentHeaders() });
    expect(own.status).toBe(201);
    const ownPath = resolveUploadPath(own.data.asset.fileUrl)!;
    expect(fs.existsSync(ownPath)).toBe(true);

    const del = await call<Any>(deleteProject, `/api/projects/${doomed.data.id}`, { ...P(doomed.data.id), method: "DELETE" });
    expect(del.status).toBe(200);
    expect(fs.existsSync(ownPath)).toBe(false);
    expect(fs.existsSync(resolveUploadPath(shared.data.asset.fileUrl)!)).toBe(true);
  });

  it("stores scriptText and directorNotes when a beat is created, without a follow-up PATCH", async () => {
    const project = await call<Any>(createProject, "/api/projects", { json: { title: "Parity Beat Create" } });
    const projectId = project.data.id as string;
    const video = await call<Any>(createVideo, `/api/projects/${projectId}/videos`, { ...P(projectId), json: { title: "Cold Open" } });
    const videoId = video.data.id as string;

    const created = await call<Any>(addBeat, `/api/videos/${videoId}/beats`, {
      ...P(videoId),
      json: { title: "Intro", duration: 8, character: "ANCHOR", scriptText: "Good evening, socks.", directorNotes: "Slow push in on the desk." },
    });
    expect(created.status, JSON.stringify(created.data)).toBe(201);
    expect(created.data.scriptText).toBe("Good evening, socks.");
    expect(created.data.directorNotes).toBe("Slow push in on the desk.");
    expect(created.data.character).toBe("ANCHOR");

    // Read it back: the text is in the database, not only in the create response.
    const stored = await call<Any>(getVideo, `/api/videos/${videoId}`, P(videoId));
    const beat = stored.data.beats.find((b: Any) => b.id === created.data.id);
    expect(beat.scriptText).toBe("Good evening, socks.");
    expect(beat.directorNotes).toBe("Slow push in on the desk.");

    // `notes` stays a working alias, and `directorNotes` wins when both are sent (same as PATCH).
    const alias = await call<Any>(addBeat, `/api/videos/${videoId}/beats`, { ...P(videoId), json: { notes: "legacy alias" } });
    expect(alias.data.directorNotes).toBe("legacy alias");
    const both = await call<Any>(addBeat, `/api/videos/${videoId}/beats`, { ...P(videoId), json: { notes: "loses", directorNotes: "wins" } });
    expect(both.data.directorNotes).toBe("wins");
  });

  it("moves a beat to another video with its takes and comments, keeping both videos' order dense", async () => {
    const project = await call<Any>(createProject, "/api/projects", { json: { title: "Parity Move Beat" } });
    const projectId = project.data.id as string;
    const mk = async (title: string) => (await call<Any>(createVideo, `/api/projects/${projectId}/videos`, { ...P(projectId), json: { title } })).data.id as string;
    const scene = await mk("Scene 2");
    const episode = await mk("Episode 1");
    const beat = async (videoId: string, title: string) => (await call<Any>(addBeat, `/api/videos/${videoId}/beats`, { ...P(videoId), json: { title } })).data.id as string;
    const e1 = await beat(episode, "E-A");
    const e2 = await beat(episode, "E-B");
    const s1 = await beat(scene, "S-A");
    const s2 = await beat(scene, "S-B");
    const s3 = await beat(scene, "S-C");

    const clip = await upload("clip-a.mp4", { projectId, name: "move_me.mp4" });
    const take = await call<Any>(addTake, `/api/beats/${s2}/takes`, { ...P(s2), json: { assetId: clip.data.asset.id, tag: "video", isActive: true } });
    expect(take.status).toBe(201);
    await call<Any>(addComment, `/api/videos/${scene}/beats/${s2}/comments`, { params: { id: scene, beatId: s2 }, json: { content: "keep me" } });

    const moved = await call<Any>(patchBeat, `/api/beats/${s2}`, { ...P(s2), method: "PATCH", json: { videoId: episode } });
    expect(moved.status, JSON.stringify(moved.data)).toBe(200);
    expect(moved.data.videoId).toBe(episode);
    expect(moved.data.order).toBe(3);

    const inserted = await call<Any>(patchBeat, `/api/beats/${s3}`, { ...P(s3), method: "PATCH", json: { videoId: episode, order: 1 } });
    expect(inserted.data.order).toBe(1);

    const ep = await call<Any>(getVideo, `/api/videos/${episode}`, P(episode));
    expect(ep.data.beats.map((b: Any) => [b.id, b.order])).toEqual([[s3, 1], [e1, 2], [e2, 3], [s2, 4]]);
    const carried = ep.data.beats.find((b: Any) => b.id === s2);
    expect(carried.takes).toHaveLength(1);
    expect(carried.takes[0].isActive).toBe(true);
    expect(carried.comments.map((c: Any) => c.content)).toEqual(["keep me"]);

    const sc = await call<Any>(getVideo, `/api/videos/${scene}`, P(scene));
    expect(sc.data.beats.map((b: Any) => [b.id, b.order])).toEqual([[s1, 1]]);

    const bad = await call<Any>(patchBeat, `/api/beats/${s1}`, { ...P(s1), method: "PATCH", json: { videoId: "no-such-video" } });
    expect(bad.status).toBe(404);
  });
});
