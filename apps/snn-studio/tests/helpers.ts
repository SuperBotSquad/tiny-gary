import { AGENT_KEY } from "./env";

export const agentHeaders = (agentId = "tiny-gary"): Record<string, string> => ({
  "x-agent-key": AGENT_KEY,
  "x-agent-id": agentId,
});

// Route handlers are generic over their params shape; the test harness passes whatever the test supplies.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (req: Request, ctx: any) => Promise<Response>;

export interface CallOptions {
  params?: Record<string, string | string[]>;
  json?: unknown;
  body?: BodyInit;
  headers?: Record<string, string>;
  method?: string;
  query?: Record<string, string>;
  /** Omit agent auth headers. */
  anonymous?: boolean;
}

/** Invoke a Next.js route handler the way the runtime would, with agent authentication by default. */
export async function call<T = unknown>(handler: Handler, url: string, opts: CallOptions = {}): Promise<{ status: number; data: T; res: Response }> {
  const u = new URL(url, "http://studio.test");
  if (opts.query) for (const [k, v] of Object.entries(opts.query)) u.searchParams.set(k, v);
  const headers: Record<string, string> = { ...(opts.anonymous ? {} : agentHeaders()), ...(opts.headers ?? {}) };
  let body: BodyInit | undefined = opts.body;
  if (opts.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(opts.json);
  }
  const method = opts.method ?? (body !== undefined ? "POST" : "GET");
  const req = new Request(u, { method, headers, body });
  const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) });
  const ct = res.headers.get("content-type") || "";
  const data = (ct.includes("application/json") ? await res.json() : null) as T;
  return { status: res.status, data, res };
}

export async function waitFor<T>(fn: () => Promise<T | null | undefined>, timeoutMs = 60000, intervalMs = 300): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}
