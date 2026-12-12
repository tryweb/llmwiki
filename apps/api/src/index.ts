import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, extname } from "node:path";

const PORT = Number(process.env.PORT ?? "8081");
const CONFIGURED_ROOT = process.env.KNOWLEDGE_ROOT ?? "/knowledge";
const SEED = "/seed-knowledge";
let ROOT = CONFIGURED_ROOT;
try {
  const files = await walk(CONFIGURED_ROOT);
  if (files.length === 0) {
    try { await walk(SEED); ROOT = SEED; } catch { /* keep configured */ }
  }
} catch {
  try { await walk(SEED); ROOT = SEED; } catch { /* keep configured */ }
}
const OPENCODE_URL = process.env.AI_ENGKIT_OPENCODE_URL ?? "http://ai-dev:4095";

async function walk(dir: string, out: string[] = []): Promise<string[]> {
  for (const e of await readdir(dir)) {
    const p = join(dir, e);
    const s = await stat(p);
    if (s.isDirectory()) await walk(p, out);
    else if (extname(p) === ".md") out.push(p);
  }
  return out;
}

function snippet(text: string, q: string, n = 200): string {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text.slice(0, n);
  return text.slice(Math.max(0, i - 80), i + n);
}

function cors(h: Headers): Headers {
  h.set("Access-Control-Allow-Origin", "*");
  h.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  h.set("Access-Control-Allow-Headers", "Content-Type");
  return h;
}
const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: cors(new Headers({ "Content-Type": "application/json" })) });

Bun.serve({
  port: PORT,
  async fetch(req) {
    if (req.method === "OPTIONS") return new Response(null, { headers: cors(new Headers()) });
    const url = new URL(req.url);
    if (url.pathname === "/healthz") return json({ ok: true, root: ROOT });
    if (url.pathname === "/api/tree") {
      try {
        const files = (await walk(ROOT)).map((f) => relative(ROOT, f));
        return json({ files });
      } catch (e) {
        return json({ error: `KNOWLEDGE_ROOT 無法讀取: ${ROOT}` }, 500);
      }
    }
    if (url.pathname === "/api/search") {
      const q = (url.searchParams.get("q") ?? "").trim();
      if (!q) return json({ results: [] });
      const files = await walk(ROOT);
      const results: { path: string; snippet: string }[] = [];
      for (const f of files.slice(0, 500)) {
        let text = "";
        try { text = await readFile(f, "utf8"); } catch { continue; }
        if (text.toLowerCase().includes(q.toLowerCase())) {
          results.push({ path: relative(ROOT, f), snippet: snippet(text, q) });
          if (results.length >= 20) break;
        }
      }
      return json({ results, q });
    }
    if (url.pathname === "/api/file") {
      const p = url.searchParams.get("path") ?? "";
      if (!p || p.includes("..") || p.startsWith("/")) return json({ error: "forbidden" }, 403);
      const full = join(ROOT, p);
      if (!full.startsWith(ROOT)) return new Response("forbidden", { status: 403 });
      try {
        const text = await readFile(full, "utf8");
        return json({ path: p, content: text });
      } catch {
        return json({ error: "not found" }, 404);
      }
    }
    if (url.pathname === "/api/ask" && req.method === "POST") {
      // Domain capability: knowledge.ask -> server-side maps to approved
      // model/agent via managed OpenCode API. Worker (this service) is the
      // only caller of ai-dev; browser never talks to ai-dev directly.
      const { question, context } = (await req.json()) as {
        question: string; context?: string;
      };
      // Minimal passthrough: echo context + hint; full LLM call wired
      // once AI_ENGKIT_OPENCODE_URL auth (opencode user) is configured.
      return json({
        answer: `Q: ${question}\n\n命中內容摘要:\n${(context ?? "").slice(0, 2000)}`,
        via: OPENCODE_URL,
        note: "MVP: 回傳檢索片段; 後續接 ai-dev session 做總結",
      });
    }
    return json({ error: "not found" }, 404);
  },
});
console.log(`llmwiki-api on :${PORT} root=${ROOT}`);
