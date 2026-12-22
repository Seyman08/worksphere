import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Server pages can render components from "use client" files, but can't call
 * their functions or read their constants (they arrive as empty stand-ins and
 * the page crashes). Shared helpers belong in src/lib instead.
 */
const ROOT = path.resolve(import.meta.dirname, "../..");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
const isClient = (file: string) => /^\s*["']use client["']/.test(readFileSync(file, "utf8"));
const resolve = (spec: string, from: string) => {
  const base = spec.startsWith("@/") ? path.join(ROOT, "src", spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  return [".tsx", ".ts", "/index.tsx", "/index.ts"].map((e) => base + e).find((f) => existsSync(f)) ?? null;
};

describe("server and browser code", () => {
  it("server files only use components (not functions or constants) from browser-only files", () => {
    const problems: string[] = [];
    for (const file of walk(path.join(ROOT, "src"))) {
      if (isClient(file)) continue;
      for (const m of readFileSync(file, "utf8").matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+"([^"]+)"/g)) {
        if (m[1]) continue;
        const target = resolve(m[3]!, file);
        if (!target || !isClient(target)) continue;
        const names = m[2]!.split(",").map((n) => n.trim()).filter((n) => n && !n.startsWith("type "));
        const bad = names.filter((n) => !/^[A-Z][a-z]/.test(n.split(" as ")[0]!));
        if (bad.length) problems.push(`${path.relative(ROOT, file)} uses ${bad.join(", ")} from ${path.relative(ROOT, target)}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
