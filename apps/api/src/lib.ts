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
