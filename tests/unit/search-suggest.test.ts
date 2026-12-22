import { describe, expect, it } from "vitest";
import { suggestionsFor } from "@/components/discover/search-suggest";
import { SEARCH_TERMS, rotatingTerms } from "@/lib/job-titles";

const texts = (q: string, roles: string[] = [], recent: string[] = []) => suggestionsFor(q, roles, recent).map((s) => s.text);

describe("search suggestions", () => {
  it("suggests titles however front end is written", () => {
    for (const q of ["front end", "frontend", "front-end", "fron"]) expect(texts(q)).toEqual(expect.arrayContaining(["Front End Developer", "Frontend Engineer"]));
  });
  it("covers every kind of work", () => {
    expect(texts("data ann")).toContain("Data Annotator");
    expect(texts("bar")).toEqual(expect.arrayContaining(["Bartender", "Barista"]));
    expect(texts("prison")).toContain("Prison Officer");
    expect(texts("nurse")[0]).toBe("Nurse");
  });
  it("shows recent searches and your roles first", () => {
    expect(texts("", ["WordPress Developer"], ["data annotator"])).toEqual(["data annotator", "WordPress Developer"]);
    expect(suggestionsFor("word", ["WordPress Developer"], [])[0]).toMatchObject({ text: "WordPress Developer", kind: "yours" });
  });
});

describe("searching the job sites", () => {
  it("takes a different slice each run and covers everything in a few days", () => {
    const a = rotatingTerms(50, new Date("2026-12-22T06:00:00Z"));
    const b = rotatingTerms(50, new Date("2026-12-22T18:00:00Z"));
    expect(a).not.toEqual(b);
    const seen = new Set<string>();
    for (let h = 0; h < 24 * 4; h += 12) for (const t of rotatingTerms(50, new Date(Date.UTC(2026, 11, 22, h)))) seen.add(t);
    expect(seen.size).toBe(SEARCH_TERMS.length);
  });
});
