import { timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";

export type ActorType = "human" | "agent";

export interface Actor {
  type: ActorType;
  /** Stable identifier: user email for humans, agent id for agents. */
  id: string;
  /** Display name used for authorship on comments/events. */
  name: string;
  email?: string;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * A named agent is trusted without a key on a local Studio: no agent keys set up, or running in
 * development mode (the local single-user tool, which already trusts every request).
 * A hosted Studio with agent keys requires a valid X-Agent-Key.
 */
function trustsNamedAgents(): boolean {
  return env.agentKeys.length === 0 || process.env.NODE_ENV === "development";
}

/**
 * Who an API call comes from. The web UI never sends X-Agent-Id, so a call that carries one is an agent.
 * A key that is presented is always checked; a wrong key is never accepted.
 */
export function resolveAgentFromHeaders(headers: Headers): Actor | null {
  const id = (headers.get("x-agent-id") || "").trim().slice(0, 64);
  const key = headers.get("x-agent-key");
  if (key && env.agentKeys.length > 0) {
    const ok = env.agentKeys.some((k) => safeEqual(k, key));
    return ok ? { type: "agent", id: id || "agent", name: id || "agent" } : null;
  }
  if (id && trustsNamedAgents()) return { type: "agent", id, name: id };
  return null;
}

/**
 * Resolve the acting principal for a request.
 * Order: agent headers -> NextAuth session cookie.
 */
export async function getActor(req: Request): Promise<Actor | null> {
  const agent = resolveAgentFromHeaders(req.headers);
  if (agent) return agent;
  // A call that presents an agent key but fails validation is rejected outright, and so is a call that
  // names an agent without the key a locked Studio requires: an agent's work is never recorded as a human's.
  if (req.headers.get("x-agent-key")) return null;
  if (req.headers.get("x-agent-id") && !trustsNamedAgents()) return null;

  // Local single-user tool: in development mode every request without agent headers is the operator.
  if (process.env.NODE_ENV === "development") {
    return {
      type: "human",
      id: "operator@snn.local",
      name: "Operator",
      email: "operator@snn.local",
    };
  }

  if (req.headers.get("cookie")) {
    try {
      const { auth } = await import("@/auth");
      const session = await auth();
      const email = session?.user?.email?.toLowerCase();
      if (email) {
        return {
          type: "human",
          id: email,
          name: session?.user?.name || email.split("@")[0],
          email,
        };
      }
    } catch {
      // No request scope (tests) or auth not configured: fall through.
    }
  }

  return null;
}
