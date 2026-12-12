import { relative } from "node:path";
import {
  MAX_RESULTS,
  MAX_SCAN,
  MAX_QUESTION_CHARS,
  resolvePath,
  resolveRoot,
  readCapped,
  snippet,
  walk,
} from "./lib.ts";

const PORT = Number(process.env.PORT ?? "8081");
const CONFIGURED_ROOT = process.env.KNOWLEDGE_ROOT ?? "/knowledge";
const SEED = "/seed-knowledge";
const ROOT = await resolveRoot(CONFIGURED_ROOT, SEED);
const OPENCODE_URL = process.env.AI_ENGKIT_OPENCODE_URL ?? "http://ai-dev:4095";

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
      } catch {
        return json({ error: `KNOWLEDGE_ROOT 無法讀取: ${ROOT}` }, 500);
      }
    }
    if (url.pathname === "/api/search") {
      const q = (url.searchParams.get("q") ?? "").trim();
      if (!q) return json({ results: [] });
      let files: string[];
      try {
        files = await walk(ROOT);
      } catch {
        return json({ error: `KNOWLEDGE_ROOT 無法讀取: ${ROOT}` }, 500);
      }
      const results: { path: string; snippet: string; truncated?: boolean }[] = [];
      for (const f of files.slice(0, MAX_SCAN)) {
        let text: string;
        let truncated = false;
        try {
          ({ text, truncated } = await readCapped(f));
        } catch {
          continue;
        }
        if (text.toLowerCase().includes(q.toLowerCase())) {
          results.push({ path: relative(ROOT, f), snippet: snippet(text, q), ...(truncated ? { truncated } : {}) });
          if (results.length >= MAX_RESULTS) break;
        }
      }
      return json({ results, q });
    }
    if (url.pathname === "/api/file") {
      const p = url.searchParams.get("path") ?? "";
      const full = resolvePath(ROOT, p);
      if (!full) return json({ error: "forbidden" }, 403);
      try {
        const { text, truncated } = await readCapped(full);
        return json({ path: p, content: text, ...(truncated ? { truncated } : {}) });
      } catch {
        return json({ error: "not found" }, 404);
      }
    }
    if (url.pathname === "/api/ask" && req.method === "POST") {
      // Domain capability: knowledge.ask -> server-side maps to approved
      // model/agent via managed OpenCode API. Worker (this service) is the
      // only caller of ai-dev; browser never talks to ai-dev directly.
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return json({ error: "invalid json" }, 400);
      }
      const { question, context } = body as { question?: unknown; context?: unknown };
      if (typeof question !== "string" || !question.trim()) {
        return json({ error: "question required" }, 400);
      }
      if (question.length > MAX_QUESTION_CHARS) {
        return json({ error: `question over ${MAX_QUESTION_CHARS} chars` }, 400);
      }
      // Minimal passthrough: echo context + hint; full LLM call wired
      // once ai-dev is reachable and auth (opencode user) is configured.
      // Auth/capability gating lands in the ai-dev wiring change, not here.
      return json({
        answer: `Q: ${question}\n\n命中內容摘要:\n${String(context ?? "").slice(0, 2000)}`,
        via: OPENCODE_URL,
        note: "MVP: 回傳檢索片段; 後續接 ai-dev session 做總結",
      });
    }
    return json({ error: "not found" }, 404);
  },
});
console.log(`llmwiki-api on :${PORT} root=${ROOT}`);
