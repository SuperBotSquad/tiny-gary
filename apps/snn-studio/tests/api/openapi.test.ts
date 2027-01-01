import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildOpenApiDocument } from "@/server/openapi";
import { GET as getOpenApi } from "@/app/api/openapi.json/route";
import { GET as getProjects } from "@/app/api/projects/route";
import { call } from "../helpers";

/** Walk src/app for route.ts files and turn their folders into OpenAPI-style paths. */
function discoverRoutes(): Array<{ path: string; methods: string[] }> {
  const root = path.resolve(process.cwd(), "src", "app");
  const out: Array<{ path: string; methods: string[] }> = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "route.ts") {
        const rel = path.relative(root, dir).split(path.sep).join("/");
        if (rel.startsWith("api/auth")) continue;
        const apiPath =
          "/" +
          rel
            .replace(/\[\.\.\.(\w+)\]/g, "{$1}")
            .replace(/\[(\w+)\]/g, "{$1}");
        const src = fs.readFileSync(full, "utf8");
        const methods = ["GET", "POST", "PATCH", "DELETE"].filter((m) => new RegExp(`export (const|async function) ${m}\\b`).test(src));
        out.push({ path: apiPath, methods });
      }
    }
  };
  walk(root);
  return out;
}

describe("OpenAPI surface", () => {
  it("is a valid 3.1 document served publicly", async () => {
    const { status, data } = await call<{ openapi: string; paths: Record<string, unknown>; components: { securitySchemes: Record<string, unknown> } }>(getOpenApi, "/api/openapi.json", { anonymous: true });
    expect(status).toBe(200);
    expect(data.openapi).toBe("3.1.0");
    expect(Object.keys(data.paths).length).toBeGreaterThan(30);
    expect(data.components.securitySchemes).toHaveProperty("agentKey");
    expect(data.components.securitySchemes).toHaveProperty("agentId");
  });

  it("documents every implemented route handler (Parity Law: agents can discover everything the UI calls)", () => {
    const doc = buildOpenApiDocument("http://studio.test");
    const missing: string[] = [];
    for (const r of discoverRoutes()) {
      if (r.path === "/api/openapi.json" || r.path === "/api/docs") continue;
      const entry = doc.paths[r.path];
      if (!entry) {
        missing.push(`${r.path} (whole path)`);
        continue;
      }
      for (const m of r.methods) {
        if (!entry[m.toLowerCase()]) missing.push(`${m} ${r.path}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("documented request bodies carry JSON schemas derived from zod", () => {
    const doc = buildOpenApiDocument("http://studio.test");
    const create = doc.paths["/api/projects"].post as { requestBody: { content: Record<string, { schema: { properties: Record<string, unknown>; required: string[] } }> } };
    const schema = create.requestBody.content["application/json"].schema;
    expect(schema.properties).toHaveProperty("title");
    expect(schema.required).toContain("title");
  });

  it("rejects anonymous API calls with 401", async () => {
    const { status } = await call(getProjects, "/api/projects", { anonymous: true });
    expect(status).toBe(401);
  });
});
