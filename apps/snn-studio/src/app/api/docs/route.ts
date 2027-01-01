import { buildOpenApiDocument } from "@/server/openapi";
import { env } from "@/server/env";

export const dynamic = "force-dynamic";

const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const METHOD_COLORS: Record<string, string> = { get: "#3b82f6", post: "#22c55e", patch: "#f59e0b", delete: "#ef4444" };

interface Param {
  name: string;
  in: string;
  required: boolean;
  schema: unknown;
}
interface Operation {
  summary: string;
  description?: string;
  tags: string[];
  parameters?: Param[];
  requestBody?: { content: Record<string, { schema: unknown }> };
  responses: Record<string, { description: string }>;
}

/**
 * Self-contained, dependency-free API reference rendered from the OpenAPI document.
 * Works offline; the raw document stays at /api/openapi.json for tooling.
 */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin || env.publicBaseUrl;
  const doc = buildOpenApiDocument(origin);
  const byTag = new Map<string, Array<{ method: string; path: string; op: Operation }>>();
  for (const [path, methods] of Object.entries(doc.paths)) {
    for (const [method, op] of Object.entries(methods as Record<string, Operation>)) {
      const tag = op.tags?.[0] ?? "Other";
      byTag.set(tag, [...(byTag.get(tag) ?? []), { method, path, op }]);
    }
  }
  const tagOrder = doc.tags.map((t) => t.name).filter((t) => byTag.has(t));

  const nav = tagOrder
    .map((t) => `<li><a href="#tag-${esc(t)}">${esc(t)}</a><span class="count">${byTag.get(t)!.length}</span></li>`)
    .join("");

  const sections = tagOrder
    .map((tag) => {
      const ops = byTag
        .get(tag)!
        .map(({ method, path, op }) => {
          const id = `${method}-${path}`.replace(/[^a-z0-9]+/gi, "-");
          const params = (op.parameters ?? [])
            .map(
              (p) =>
                `<tr><td><code>${esc(p.name)}</code></td><td>${esc(p.in)}</td><td>${p.required ? "required" : "optional"}</td><td><code>${esc(
                  JSON.stringify(p.schema),
                )}</code></td></tr>`,
            )
            .join("");
          const bodies = op.requestBody
            ? Object.entries(op.requestBody.content)
                .map(
                  ([ct, v]) =>
                    `<details open><summary>Request body <code>${esc(ct)}</code></summary><pre>${esc(JSON.stringify(v.schema, null, 2))}</pre></details>`,
                )
                .join("")
            : "";
          const responses = Object.entries(op.responses)
            .map(([code, r]) => `<span class="resp"><b>${esc(code)}</b> ${esc(r.description)}</span>`)
            .join(" ");
          const curl =
            method === "get"
              ? `curl -H "X-Agent-Key: $SNN_AGENT_KEY" -H "X-Agent-Id: tiny-gary" ${origin}${path}`
              : `curl -X ${method.toUpperCase()} -H "X-Agent-Key: $SNN_AGENT_KEY" -H "X-Agent-Id: tiny-gary" -H "content-type: application/json" -d '{}' ${origin}${path}`;
          return `<article class="op" id="${esc(id)}">
  <header><span class="method" style="background:${METHOD_COLORS[method] ?? "#888"}">${esc(method.toUpperCase())}</span><code class="path">${esc(path)}</code><span class="summary">${esc(op.summary)}</span></header>
  ${op.description ? `<p class="desc">${esc(op.description)}</p>` : ""}
  ${params ? `<table><thead><tr><th>Param</th><th>In</th><th></th><th>Schema</th></tr></thead><tbody>${params}</tbody></table>` : ""}
  ${bodies}
  <p class="responses">${responses}</p>
  <details><summary>curl</summary><pre>${esc(curl)}</pre></details>
</article>`;
        })
        .join("");
      return `<section id="tag-${esc(tag)}"><h2>${esc(tag)}</h2>${ops}</section>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.info.title)} — API Reference</title>
<style>
  :root{color-scheme:dark}
  *{box-sizing:border-box}
  body{margin:0;background:#0f1013;color:#e6e7ea;font:14px/1.5 ui-sans-serif,system-ui,"Segoe UI",Roboto,sans-serif}
  a{color:#9ec5ff;text-decoration:none}a:hover{text-decoration:underline}
  code,pre{font-family:ui-monospace,"Cascadia Mono",Consolas,monospace;font-size:12px}
  pre{background:#16181d;border:1px solid #24262c;border-radius:8px;padding:10px;overflow:auto;margin:6px 0}
  .layout{display:grid;grid-template-columns:240px 1fr;min-height:100vh}
  nav{position:sticky;top:0;height:100vh;overflow:auto;border-right:1px solid #24262c;padding:20px 16px;background:#121317}
  nav h1{font-size:15px;margin:0 0 4px}nav .ver{color:#8b8f98;font-size:12px;margin-bottom:14px}
  nav ul{list-style:none;padding:0;margin:0}nav li{display:flex;justify-content:space-between;padding:4px 6px;border-radius:6px}nav li:hover{background:#1b1d23}
  nav .count{color:#6b7080;font-size:11px}
  main{padding:24px 32px;max-width:1100px}
  .intro{color:#aeb2bb;margin-bottom:16px}
  .auth{background:#16181d;border:1px solid #24262c;border-radius:10px;padding:12px 14px;margin-bottom:24px}
  h2{font-size:18px;margin:28px 0 10px;padding-bottom:6px;border-bottom:1px solid #24262c}
  .op{border:1px solid #24262c;border-radius:10px;padding:12px 14px;margin:10px 0;background:#131519}
  .op header{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .method{color:#000;font-weight:700;font-size:11px;padding:2px 8px;border-radius:6px;letter-spacing:.3px}
  .path{font-size:13px}.summary{color:#aeb2bb}
  .desc{color:#c3c7cf;margin:8px 0 4px}
  table{border-collapse:collapse;width:100%;margin:8px 0;font-size:12px}th,td{text-align:left;padding:4px 8px;border-bottom:1px solid #24262c}th{color:#8b8f98;font-weight:500}
  details{margin:6px 0}summary{cursor:pointer;color:#aeb2bb;font-size:12px}
  .responses{font-size:12px;color:#8b8f98}.resp b{color:#c3c7cf}.resp{margin-right:12px}
  @media (max-width:800px){.layout{grid-template-columns:1fr}nav{position:static;height:auto}}
</style></head>
<body><div class="layout">
<nav><h1>${esc(doc.info.title)}</h1><div class="ver">v${esc(doc.info.version)} · OpenAPI ${esc(doc.openapi)}</div><ul>${nav}</ul>
<p style="margin-top:16px;font-size:12px"><a href="/api/openapi.json">openapi.json</a> · <a href="/">Back to studio</a></p></nav>
<main>
  <p class="intro">${esc(doc.info.description)}</p>
  <div class="auth"><b>Authentication</b><br>Agents: <code>X-Agent-Key: &lt;key&gt;</code> and <code>X-Agent-Id: &lt;agent-name&gt;</code> on every request.<br>Humans: NextAuth session cookie (Google sign-in). Server: <code>${esc(origin)}</code></div>
  ${sections}
</main></div></body></html>`;

  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60" } });
}
