import { afterEach, describe, expect, it } from "vitest";
import { getActor, resolveAgentFromHeaders } from "@/server/auth/actor";
import { AGENT_KEY } from "../env";

describe("agent authentication", () => {
  it("accepts a valid X-Agent-Key and uses X-Agent-Id as identity", () => {
    const actor = resolveAgentFromHeaders(new Headers({ "x-agent-key": AGENT_KEY, "x-agent-id": "iris" }));
    expect(actor).toEqual({ type: "agent", id: "iris", name: "iris" });
  });
  it("defaults the id when X-Agent-Id is missing", () => {
    expect(resolveAgentFromHeaders(new Headers({ "x-agent-key": AGENT_KEY }))?.id).toBe("agent");
  });
  it("rejects wrong or missing keys", () => {
    expect(resolveAgentFromHeaders(new Headers({ "x-agent-key": "nope", "x-agent-id": "x" }))).toBeNull();
    expect(resolveAgentFromHeaders(new Headers({}))).toBeNull();
    expect(resolveAgentFromHeaders(new Headers({ "x-agent-key": AGENT_KEY.slice(0, -1) }))).toBeNull();
  });
  it("getActor returns null for anonymous requests without session", async () => {
    expect(await getActor(new Request("http://x/api/projects"))).toBeNull();
  });
  it("getActor returns null for invalid agent keys without fallback", async () => {
    const bad = await getActor(new Request("http://x/api/projects", { headers: { "x-agent-key": "wrong", "x-agent-id": "x" } }));
    expect(bad).toBeNull();
  });
  it("a hosted Studio with keys rejects an agent id without a key (never falls back to a human)", async () => {
    const r = await getActor(new Request("http://x/api/projects", { headers: { "x-agent-id": "tiny-gary" } }));
    expect(r).toBeNull();
  });
});

describe("agent identity with no agent keys set up (local install)", () => {
  const saved = process.env.AGENT_API_KEYS;
  afterEach(() => {
    process.env.AGENT_API_KEYS = saved;
  });
  it("an API call that names its agent is that agent, no key needed", async () => {
    process.env.AGENT_API_KEYS = "";
    const actor = await getActor(new Request("http://x/api/projects", { headers: { "x-agent-id": "tiny-gary" } }));
    expect(actor).toEqual({ type: "agent", id: "tiny-gary", name: "tiny-gary" });
  });
  it("with keys set up, a local (development) Studio still trusts a named agent", async () => {
    const env = process.env as Record<string, string | undefined>;
    const savedNodeEnv = env.NODE_ENV;
    env.NODE_ENV = "development";
    try {
      const actor = await getActor(new Request("http://x/api/projects", { headers: { "x-agent-id": "tiny-gary" } }));
      expect(actor).toEqual({ type: "agent", id: "tiny-gary", name: "tiny-gary" });
      const bad = await getActor(new Request("http://x/api/projects", { headers: { "x-agent-id": "tiny-gary", "x-agent-key": "wrong" } }));
      expect(bad).toBeNull();
    } finally {
      env.NODE_ENV = savedNodeEnv;
    }
  });
  it("a call with no agent id is not an agent", () => {
    process.env.AGENT_API_KEYS = "";
    expect(resolveAgentFromHeaders(new Headers({}))).toBeNull();
  });
});
