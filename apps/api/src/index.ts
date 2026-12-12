import { relative } from "node:path";
import {
  MAX_QUESTION_CHARS,
  askAi,
  fallbackHeads,
  resolvePath,
  resolveRoot,
  readCapped,
  searchKb,
  walk,
} from "./lib.ts";

const PORT = Number(process.env.PORT ?? "8081");
const CONFIGURED_ROOT = process.env.KNOWLEDGE_ROOT ?? "/knowledge";
const SEED = "/seed-knowledge";
const ROOT = await resolveRoot(CONFIGURED_ROOT, SEED);
const LLM_URL = process.env.LLM_URL ?? "http://llmwiki-llm:4095";
const LLM_PASSWORD = process.env.OPENCODE_SERVER_PASSWORD ?? "";
const ASK_AGENT = process.env.ASK_AGENT ?? "plan";
const ASK_MODEL = process.env.ASK_MODEL ?? "";
const ASK_TIMEOUT_MS = Number(process.env.ASK_TIMEOUT_MS ?? "90000");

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
      try {
        return json({ results: await searchKb(ROOT, q), q });
      } catch {
        return json({ error: `KNOWLEDGE_ROOT 無法讀取: ${ROOT}` }, 500);
      }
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
      // agent/model via self-hosted OpenCode (llmwiki-llm, 內網 only).
      // Browser never talks to llm; agent/model are server-side constants.
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return json({ error: "invalid json" }, 400);
      }
      const { question } = body as { question?: unknown };
      if (typeof question !== "string" || !question.trim()) {
        return json({ error: "question required" }, 400);
      }
      if (question.length > MAX_QUESTION_CHARS) {
        return json({ error: `question over ${MAX_QUESTION_CHARS} chars` }, 400);
      }
      let hits;
      try {
        hits = await searchKb(ROOT, question);
      } catch {
        return json({ error: `KNOWLEDGE_ROOT 無法讀取: ${ROOT}` }, 500);
      }
      // 無命中時退回各檔開頭：讓 LLM 對主題類問題有內容依據，來源可點。
      let extraContext = "";
      if (hits.length === 0) {
        try {
          hits = await fallbackHeads(ROOT);
        } catch {
          /* 维持無 context */
        }
      }
      try {
        const { answer, sources } = await askAi(
          {
            baseUrl: LLM_URL,
            password: LLM_PASSWORD,
            agent: ASK_AGENT,
            model: ASK_MODEL,
            timeoutMs: ASK_TIMEOUT_MS,
          },
          question,
          hits,
          extraContext,
        );
        return json({ answer, sources: sources.map((s) => ({ path: s.path, snippet: s.snippet })) });
      } catch (e) {
        return json({ error: `ask failed: ${e instanceof Error ? e.message : "unknown"}` }, 502);
      }
    }
    return json({ error: "not found" }, 404);
  },
});
console.log(`llmwiki-api on :${PORT} root=${ROOT}`);
