import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, extname } from "node:path";

export const MAX_SCAN = 500;
export const MAX_RESULTS = 20;
export const MAX_FILE_BYTES = 1024 * 1024;
export const MAX_QUESTION_CHARS = 2000;

/** 遞迴列出 .md；單一子目錄不可讀時略過，不炸整單。 */
export async function walk(dir: string, out: string[] = []): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir);
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e);
    let s;
    try {
      s = await stat(p);
    } catch {
      continue;
    }
    if (s.isDirectory()) await walk(p, out);
    else if (extname(p) === ".md") out.push(p);
  }
  return out;
}

export function snippet(text: string, q: string, n = 200): string {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text.slice(0, n);
  return text.slice(Math.max(0, i - 80), i + n);
}

/** 路徑守衛：擋空、`..`、絕對路徑、脫離 ROOT。 */
export function resolvePath(root: string, p: string): string | null {
  if (!p || p.includes("..") || p.startsWith("/")) return null;
  const full = join(root, p);
  if (full !== root && !full.startsWith(root + "/")) return null;
  if (relative(root, full).startsWith("..")) return null;
  return full;
}

/** 啟動時決定 ROOT：configured 空或不可讀且 seed 可讀 → seed。 */
export async function resolveRoot(configured: string, seed: string): Promise<string> {
  try {
    if ((await walk(configured)).length > 0) return configured;
  } catch {
    /* fall through to seed */
  }
  try {
    await walk(seed);
    return seed;
  } catch {
    return configured;
  }
}

/** 讀檔＋1MB 截斷。 */
export async function readCapped(path: string): Promise<{ text: string; truncated: boolean }> {
  const fh = await import("node:fs/promises").then((m) => m.open(path, "r"));
  try {
    const stat = await fh.stat();
    if (stat.size <= MAX_FILE_BYTES) {
      return { text: await fh.readFile("utf8"), truncated: false };
    }
    const buf = Buffer.alloc(MAX_FILE_BYTES);
    await fh.read(buf, 0, MAX_FILE_BYTES, 0);
    return { text: buf.toString("utf8"), truncated: true };
  } finally {
    await fh.close();
  }
}

export interface Hit {
  path: string;
  snippet: string;
  truncated?: boolean;
}

/** 共用檢索：tree/search/ask 同一入口。
 * 問句先整串比對（精確優先），再按標點／空白斷詞任一命中補足。
 * 中文問句如「psalm 重點？」可拆出 psalm／重點各自命中。 */
export function tokenize(q: string): string[] {
  const tokens = q
    .split(/[\s,.，。？?！!、；;：:·—\-_/\\|()（）【】[\]{}《》"「」]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const out: string[] = [];
  if (!tokens.includes(q)) out.push(q);
  for (const t of tokens) if (!out.includes(t)) out.push(t);
  return out;
}

/** 共用檢索：tree/search/ask 同一入口。 */
export async function searchKb(root: string, q: string): Promise<Hit[]> {
  const files = await walk(root);
  const terms = tokenize(q);
  const seen = new Set<string>();
  const results: Hit[] = [];
  for (const term of terms) {
    for (const f of files.slice(0, MAX_SCAN)) {
      if (seen.has(f)) continue;
      let text: string;
      let truncated = false;
      try {
        ({ text, truncated } = await readCapped(f));
      } catch {
        continue;
      }
      if (text.toLowerCase().includes(term.toLowerCase())) {
        seen.add(f);
        results.push({ path: relative(root, f), snippet: snippet(text, term), ...(truncated ? { truncated } : {}) });
        if (results.length >= MAX_RESULTS) return results;
      }
    }
  }
  return results;
}

export interface AskConfig {
  baseUrl: string;
  password: string;
  agent: string;
  /** "provider/model" 字串；空字串＝用 agent 預設 */
  model: string;
  timeoutMs: number;
}

/** "opencode-go/muse-spark-1.3" → Model.Ref {providerID,modelID,id} */
export function toModelRef(model: string): Record<string, string> | undefined {
  const i = model.indexOf("/");
  if (i <= 0 || i === model.length - 1) return undefined;
  return { providerID: model.slice(0, i), modelID: model.slice(i + 1), id: model };
}

export interface AskResult {
  answer: string;
  sources: Hit[];
}

function msgText(m: Record<string, unknown>): string | null {
  if (m.type !== "assistant") return null;
  const content = m.content;
  if (!Array.isArray(content)) return null;
  const parts: string[] = [];
  for (const c of content as Array<Record<string, unknown>>) {
    if (c.type === "text" && typeof c.text === "string") parts.push(c.text);
  }
  return parts.length ? parts.join("\n") : null;
}

/** 無命中退路：每檔開頭 head 組成 context（預算內），讓主題類問題有依據。
 * 回傳的 Hit 照常進 sources，可點開核對。 */
export async function fallbackHeads(root: string, maxChars = 24000, perFile = 800): Promise<Hit[]> {
  const files = await walk(root);
  const hits: Hit[] = [];
  let used = 0;
  for (const f of files.slice(0, MAX_SCAN)) {
    let text: string;
    try {
      ({ text } = await readCapped(f));
    } catch {
      continue;
    }
    const head = text.slice(0, perFile);
    if (used + head.length > maxChars) break;
    used += head.length;
    hits.push({ path: relative(root, f), snippet: head });
  }
  return hits;
}

/**
 * 每問 ephemeral session：建→問→poll→刪，不重用。
 * 失敗丟錯（呼叫方轉 502）；刪 session best effort。
 */
export async function askAi(cfg: AskConfig, question: string, hits: Hit[], extraContext = ""): Promise<AskResult> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.password) headers.Authorization = "Basic " + Buffer.from(`opencode:${cfg.password}`).toString("base64");
  const req = async (method: string, path: string, body?: unknown): Promise<Response> => {
    const r = await fetch(cfg.baseUrl + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
    if (!r.ok) throw new Error(`llm ${method} ${path}: ${r.status}`);
    return r;
  };
  const context = hits.length
    ? hits
        .map((h) => `--- ${h.path}\n${h.snippet.slice(0, 2000)}`)
        .join("\n\n")
        .slice(0, 12000)
    : extraContext.slice(0, 12000);
  const prompt = `你是知識庫問答助手，只能依據以下本站知識${hits.length ? "片段" : "檔案開頭"}回答，不知道就說不知道，不要編造。
回答要求：使用繁體中文，結構完整——先給結論，再逐類列點（每類含代表檔案路徑），
內容要具體充實，不要只寫兩三句就收尾；若提供的是檔案開頭而非全文，如實說明依據範圍。
\n\n問題：${question}\n\n知識${hits.length ? "片段" : "檔案開頭"}：\n${context || "（本次檢索無命中）"}`;
  let sessionId = "";
  try {
    const created = (await (await req("POST", "/api/session", {
      agent: cfg.agent,
      // v2 Model.Ref 須是 {providerID,modelID,id} 物件；字串直接送會 400
      ...(cfg.model && toModelRef(cfg.model) ? { model: toModelRef(cfg.model) } : {}),
    })).json()) as { data: { id: string } };
    sessionId = created.data.id;
    // v2 只吃 top-level {text} shorthand（{prompt:{text}} 會 400；v1 反之）。
    await req("POST", `/api/session/${sessionId}/prompt`, { text: prompt });
    const deadline = Date.now() + cfg.timeoutMs;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1000));
      const list = (await (await req("GET", `/api/session/${sessionId}/message`)).json()) as {
        data: Array<Record<string, unknown>>;
      };
      for (let i = list.data.length - 1; i >= 0; i--) {
        const t = msgText(list.data[i]);
        if (t) return { answer: t, sources: hits };
      }
    }
    throw new Error("llm timeout");
  } finally {
    if (sessionId) {
      try {
        await req("DELETE", `/api/session/${sessionId}`);
      } catch {
        /* best effort */
      }
    }
  }
}
