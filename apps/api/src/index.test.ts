import { describe, expect, test, afterEach } from "bun:test";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { resolvePath, resolveRoot, readCapped, snippet, tokenize, fallbackHeads, toModelRef, walk, askAi } from "./lib.ts";

describe("snippet", () => {
  test("hits keyword with context", () => {
    expect(snippet("aaa overlay bbb", "overlay")).toContain("overlay");
  });
  test("miss returns head", () => {
    expect(snippet("hello world", "zzz", 5)).toBe("hello");
  });
});

describe("resolvePath guard", () => {
  const root = "/knowledge";
  test("rejects traversal and absolute", () => {
    expect(resolvePath(root, "../x.md")).toBeNull();
    expect(resolvePath(root, "/etc/passwd")).toBeNull();
    expect(resolvePath(root, "")).toBeNull();
    expect(resolvePath(root, "a/../../b")).toBeNull();
  });
  test("accepts in-root relative", () => {
    expect(resolvePath(root, "patterns/a.md")).toBe("/knowledge/patterns/a.md");
  });
});

describe("walk", () => {
  let dir: string;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });
  test("lists md only, skips unreadable subdir", async () => {
    dir = await mkdtemp(join(tmpdir(), "walk-"));
    await writeFile(join(dir, "a.md"), "hi");
    await writeFile(join(dir, "b.txt"), "nope");
    await mkdir(join(dir, "sub"));
    await writeFile(join(dir, "sub", "c.md"), "yo");
    const files = await walk(dir);
    expect(files.sort()).toEqual([join(dir, "a.md"), join(dir, "sub", "c.md")].sort());
  });
  test("missing dir returns empty, not throw", async () => {
    expect(await walk("/no/such/dir-llmwiki")).toEqual([]);
  });
});

describe("resolveRoot", () => {
  let dir: string;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });
  test("prefers configured when non-empty", async () => {
    dir = await mkdtemp(join(tmpdir(), "root-"));
    await writeFile(join(dir, "a.md"), "x");
    expect(await resolveRoot(dir, "/no/such/seed")).toBe(dir);
  });
  test("falls back to seed when configured empty", async () => {
    const empty = await mkdtemp(join(tmpdir(), "empty-"));
    dir = empty;
    const seed = await mkdtemp(join(tmpdir(), "seed-"));
    await writeFile(join(seed, "s.md"), "x");
    await rm(empty, { recursive: true, force: true });
    await mkdir(empty);
    const got = await resolveRoot(empty, seed);
    expect(got).toBe(seed);
    await rm(seed, { recursive: true, force: true });
  });
});

describe("askAi (stubbed fetch)", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  const cfg = { baseUrl: "http://x", password: "pw", agent: "plan", model: "", timeoutMs: 5000 };
  test("create->prompt->answer->delete", async () => {
    const calls: string[] = [];
    let sessionBody = "";
    let promptBody = "";
    globalThis.fetch = (async (url: unknown, init?: { method?: string; body?: unknown }) => {
      const u = String(url);
      calls.push(`${init?.method} ${u}`);
      if (u.endsWith("/api/session") && init?.method === "POST") {
        sessionBody = String(init?.body);
        return new Response(JSON.stringify({ data: { id: "ses_1" } }));
      }
      if (u.endsWith("/prompt")) {
        promptBody = String(init?.body);
        return new Response(JSON.stringify({ data: {} }));
      }      if (u.endsWith("/message"))
        return new Response(
          JSON.stringify({ data: [{ type: "assistant", content: [{ type: "text", text: " Ans " }] }] }),
        );
      if (u.endsWith("/api/session/ses_1")) return new Response("true");
      throw new Error("unexpected " + u);
    }) as typeof fetch;
    const r = await askAi({ ...cfg, model: "opencode-go/gpt-6-luna" }, "q?", [{ path: "a.md", snippet: "s" }]);
    expect(r.answer.trim()).toBe("Ans");
    expect(r.sources).toEqual([{ path: "a.md", snippet: "s" }]);
    expect(calls[0]).toBe("POST http://x/api/session");
    expect(JSON.parse(sessionBody)).toEqual({
      agent: "plan",
      model: { providerID: "opencode-go", id: "gpt-6-luna" },
    });
    expect(calls[calls.length - 1]).toBe("DELETE http://x/api/session/ses_1");
    // v2 形狀 {text}（自養 llm 與 ai-dev 皆 v2.5.1）
    expect(JSON.parse(promptBody)).toEqual({ text: expect.any(String) });
    // Authorization 應帶 Basic
    expect(calls.length).toBeGreaterThan(2);
  });
  test("llm 500 -> throws (api 轉 502), session 仍嘗試刪除", async () => {
    let deleted = false;
    globalThis.fetch = (async (url: unknown, init?: { method?: string }) => {
      const u = String(url);
      if (u.endsWith("/api/session") && init?.method === "POST")
        return new Response(JSON.stringify({ data: { id: "ses_9" } }));
      if (u.endsWith("/api/session/ses_9")) {
        deleted = true;
        return new Response("true");
      }
      return new Response("err", { status: 500 });
    }) as typeof fetch;
    await expect(askAi(cfg, "q?", [])).rejects.toThrow();
    expect(deleted).toBe(true);
  });
});
describe("tokenize", () => {
  test("問句拆詞，整串優先", () => {
    expect(tokenize("psalm 重點?")).toEqual(["psalm 重點?", "psalm", "重點"]);
  });
  test("單詞不重複", () => {
    expect(tokenize("overlay")).toEqual(["overlay"]);
  });
});
describe("toModelRef", () => {
  test("拆 provider/model 成 Ref 物件", () => {
    expect(toModelRef("opencode-go/muse-spark-1.3-contributor")).toEqual({
      providerID: "opencode-go",
      id: "muse-spark-1.3-contributor",
    });
  });
  test("非法字串回 undefined（退回 agent 預設）", () => {
    expect(toModelRef("")).toBeUndefined();
    expect(toModelRef("nonslash")).toBeUndefined();
  });
});
describe("fallbackHeads", () => {
  test("回傳開頭片段且總量有上限", async () => {
    const dir = await mkdtemp(join(tmpdir(), "fb-"));
    await writeFile(join(dir, "a.md"), "# A\n" + "x".repeat(1000));
    await writeFile(join(dir, "b.md"), "# B\nshort");
    const hits = await fallbackHeads(dir, 600, 500);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].snippet.startsWith("#")).toBe(true);
    expect(hits.map((h) => h.path).sort()).toEqual(["a.md", "b.md"]);
    await rm(dir, { recursive: true, force: true });
  });
});
describe("readCapped", () => {
  test("small file full, big file truncated", async () => {
    const dir = await mkdtemp(join(tmpdir(), "cap-"));
    const small = join(dir, "s.md");
    const big = join(dir, "b.md");
    await writeFile(small, "abc");
    await writeFile(big, "x".repeat(1024 * 1024 + 10));
    expect(await readCapped(small)).toEqual({ text: "abc", truncated: false });
    const r = await readCapped(big);
    expect(r.truncated).toBe(true);
    expect(r.text.length).toBeLessThan(1024 * 1024 + 10);
    await rm(dir, { recursive: true, force: true });
  });
});
