import { describe, expect, it } from "vitest";
import { agentHeaders, call } from "../helpers";

import { POST as createProject } from "@/app/api/projects/route";
import { DELETE as deleteProject } from "@/app/api/projects/[id]/route";
import { POST as createVideo } from "@/app/api/projects/[id]/videos/route";
import { GET as listProjectComments, POST as addProjectComment } from "@/app/api/projects/[id]/comments/route";
import { GET as listVideoComments, POST as addVideoComment } from "@/app/api/videos/[id]/comments/route";
import { GET as getVideo } from "@/app/api/videos/[id]/route";
import { POST as addBeat } from "@/app/api/videos/[id]/beats/route";
import { POST as addBeatComment } from "@/app/api/videos/[id]/beats/[beatId]/comments/route";
import { DELETE as deleteComment, PATCH as patchComment } from "@/app/api/comments/[id]/route";
import { GET as listEvents } from "@/app/api/projects/[id]/events/route";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const P = (id: string) => ({ params: { id } });

describe("comments on a whole project and a whole video", () => {
  it("keeps project, video and beat comments apart, and shares edit / resolve / delete", async () => {
    const project = await call<Any>(createProject, "/api/projects", { json: { title: "Scope Comments" } });
    const pid = project.data.id;
    const video = await call<Any>(createVideo, `/api/projects/${pid}/videos`, { ...P(pid), json: { title: "Cut A" } });
    const vid = video.data.id;
    const beat = await call<Any>(addBeat, `/api/videos/${vid}/beats`, { ...P(vid), json: { title: "One" } });

    const pc = await call<Any>(addProjectComment, `/api/projects/${pid}/comments`, { ...P(pid), json: { content: "  project note  " }, headers: agentHeaders() });
    expect(pc.status, JSON.stringify(pc.data)).toBe(201);
    expect(pc.data).toMatchObject({ projectId: pid, videoId: null, beatId: null, content: "project note", authorType: "agent", resolved: false });

    const vc = await call<Any>(addVideoComment, `/api/videos/${vid}/comments`, { ...P(vid), json: { content: "video note" } });
    expect(vc.status, JSON.stringify(vc.data)).toBe(201);
    expect(vc.data).toMatchObject({ videoId: vid, projectId: null, beatId: null });

    await call<Any>(addBeatComment, `/api/videos/${vid}/beats/${beat.data.id}/comments`, { params: { id: vid, beatId: beat.data.id }, json: { content: "beat note" } });

    const pList = await call<Any[]>(listProjectComments, `/api/projects/${pid}/comments`, P(pid));
    expect(pList.data.map((c) => c.content)).toEqual(["project note"]);
    const bySlug = await call<Any[]>(listProjectComments, `/api/projects/${project.data.slug}/comments`, P(project.data.slug));
    expect(bySlug.data).toHaveLength(1);
    const vList = await call<Any[]>(listVideoComments, `/api/videos/${vid}/comments`, P(vid));
    expect(vList.data.map((c) => c.content)).toEqual(["video note"]);
    const full = await call<Any>(getVideo, `/api/videos/${vid}`, P(vid));
    expect(full.data.beats[0].comments.map((c: Any) => c.content)).toEqual(["beat note"]);

    const resolved = await call<Any>(patchComment, `/api/comments/${vc.data.id}`, { ...P(vc.data.id), method: "PATCH", json: { resolved: true, content: "video note, edited" } });
    expect(resolved.data).toMatchObject({ resolved: true, content: "video note, edited" });

    const events = await call<Any>(listEvents, `/api/projects/${pid}/events`, P(pid));
    const added = (events.data.events ?? events.data).filter((e: Any) => e.eventType === "comment_added");
    expect(added.length).toBe(3);

    const empty = await call<Any>(addVideoComment, `/api/videos/${vid}/comments`, { ...P(vid), json: { content: "   " } });
    expect(empty.status).toBe(400);
    const missing = await call<Any>(addVideoComment, `/api/videos/nope/comments`, { ...P("nope"), json: { content: "x" } });
    expect(missing.status).toBe(404);

    await call<Any>(deleteComment, `/api/comments/${pc.data.id}`, { ...P(pc.data.id), method: "DELETE" });
    expect((await call<Any[]>(listProjectComments, `/api/projects/${pid}/comments`, P(pid))).data).toHaveLength(0);

    // Deleting the project takes the video's comments with it.
    await call<Any>(deleteProject, `/api/projects/${pid}`, { ...P(pid), method: "DELETE" });
    expect((await call<Any>(listVideoComments, `/api/videos/${vid}/comments`, P(vid))).status).toBe(404);
  });
});
