import { describe, expect, it } from "vitest";
import { call } from "../helpers";

import { GET as listProjects, POST as createProject } from "@/app/api/projects/route";
import { GET as getProject, PATCH as patchProject } from "@/app/api/projects/[id]/route";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const P = (id: string) => ({ params: { id } });

describe("project status lifecycle (QA for 'cannot toggle project status')", () => {
  it("accepts every status the hub offers, by id and by slug, and reflects it in GET + list", async () => {
    const created = await call<Any>(createProject, "/api/projects", { json: { title: "Status QA Project" } });
    expect(created.status).toBe(201);
    const id = created.data.id as string;
    const slug = created.data.slug as string;
    expect(created.data.status).toBe("active");

    for (const status of ["completed", "archived", "active"]) {
      const r = await call<Any>(patchProject, `/api/projects/${id}`, { ...P(id), method: "PATCH", json: { status } });
      expect(r.status, `PATCH status=${status} -> ${JSON.stringify(r.data)}`).toBe(200);
      expect(r.data.status).toBe(status);
      const g = await call<Any>(getProject, `/api/projects/${id}`, P(id));
      expect(g.data.status).toBe(status);
    }

    // Hub passes project.id, but agents may address by slug.
    const bySlug = await call<Any>(patchProject, `/api/projects/${slug}`, { ...P(slug), method: "PATCH", json: { status: "archived" } });
    expect(bySlug.status).toBe(200);
    expect(bySlug.data.status).toBe("archived");

    const list = await call<Any[]>(listProjects, "/api/projects");
    expect(list.data.find((p) => p.id === id)?.status).toBe("archived");
  });

  it("accepts 'done' and 'dead' statuses", async () => {
    const created = await call<Any>(createProject, "/api/projects", { json: { title: "Status QA Project 2" } });
    const id = created.data.id as string;
    for (const status of ["done", "dead"]) {
      const r = await call<Any>(patchProject, `/api/projects/${id}`, { ...P(id), method: "PATCH", json: { status } });
      expect(r.status).toBe(200);
      expect(r.data.status).toBe(status);
    }
  });
});
