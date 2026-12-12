import { describe, expect, test, afterEach } from "bun:test";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { resolvePath, resolveRoot, readCapped, snippet, walk } from "./lib.ts";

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
