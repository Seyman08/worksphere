import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NAV_ITEMS } from "@/lib/navigation";

const APP_DIR = path.resolve(import.meta.dirname, "../../src/app");
const SRC_DIR = path.resolve(import.meta.dirname, "../../src");

/** Collects every URL path served by a page.tsx or route.ts under src/app. */
function collectRoutes(dir: string, prefix = ""): Set<string> {
  const routes = new Set<string>();
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      // (group) folders don't appear in the URL.
      const segment = /^\(.*\)$/.test(entry) ? "" : `/${entry}`;
      for (const r of collectRoutes(full, prefix + segment)) routes.add(r);
    } else if (/^(page\.tsx|route\.ts)$/.test(entry)) {
      routes.add(prefix || "/");
    }
  }
  return routes;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(tsx?|ts)$/.test(entry) ? [full] : [];
  });
}

const routes = collectRoutes(APP_DIR);

describe("navigation", () => {
  it("every sidebar item has a page", () => {
    for (const item of NAV_ITEMS) expect(routes, item.href).toContain(item.href);
  });

  it("every internal link and redirect points at a real route", () => {
    const pattern = /(?:href=|redirect\(|pathname = |href: )["'`](\/[a-z0-9\-/]*)/gi;
    const broken: string[] = [];
    for (const file of sourceFiles(SRC_DIR)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(pattern)) {
        const target = match[1]!.replace(/\/$/, "") || "/";
        if (!routes.has(target)) broken.push(`${path.relative(SRC_DIR, file)} -> ${target}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it("the auth email templates link to the confirm handler", () => {
    for (const t of ["confirm.html", "recovery.html"]) {
      const html = readFileSync(path.resolve(import.meta.dirname, "../../supabase/templates", t), "utf8");
      expect(html).toContain("/auth/confirm?token_hash=");
    }
    expect(existsSync(path.join(APP_DIR, "auth/confirm/route.ts"))).toBe(true);
  });
});
