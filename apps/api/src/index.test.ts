import { describe, expect, test } from "bun:test";

// pure-logic mirror of snippet() for unit test
function snippet(text: string, q: string, n = 200): string {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text.slice(0, n);
  return text.slice(Math.max(0, i - 80), i + n);
}

describe("snippet", () => {
  test("hits keyword with context", () => {
    const s = snippet("aaa overlay bbb", "overlay");
    expect(s).toContain("overlay");
  });
  test("miss returns head", () => {
    expect(snippet("hello world", "zzz", 5)).toBe("hello");
  });
});

describe("path guard", () => {
  const guard = (p: string) => !(!p || p.includes("..") || p.startsWith("/"));
  test("rejects traversal", () => {
    expect(guard("../x.md")).toBe(false);
    expect(guard("/etc/passwd")).toBe(false);
    expect(guard("patterns/a.md")).toBe(true);
  });
});
