import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
import { mixSources, parsePublicSearch } from "@/server/public/search";

describe("public job search", () => {
  it("mixes sources and avoids the same company twice in a row", () => {
    const rows = [
      ...Array.from({ length: 4 }, (_, i) => ({ id: `u${i}`, source_key: "usajobs", organisation_name: i < 2 ? "A" : "B" })),
      { id: "g1", source_key: "greenhouse", organisation_name: "C" },
      { id: "h1", source_key: "himalayas", organisation_name: "D" },
    ];
    const out = mixSources(rows).map((r) => r.id);
    expect(out.slice(0, 3)).toEqual(["u0", "g1", "h1"]);
    expect(out).toHaveLength(6);
    expect(new Set(out).size).toBe(6);
  });
  it("reads safe search options", () => {
    // Old ?where=ng links become the Nigeria country filter.
    expect(parsePublicSearch({ q: " nurse ", where: "NG", page: "9" })).toEqual({ q: "nurse", where: null, country: "NG", work: null, page: 5 });
    expect(parsePublicSearch({ where: "uk" })).toMatchObject({ country: "GB" });
    // Old ?where=remote becomes the Remote way of working.
    expect(parsePublicSearch({ where: "remote" })).toMatchObject({ where: null, country: null, work: "remote" });
    expect(parsePublicSearch({ country: "ke", work: "hybrid" })).toMatchObject({ country: "KE", work: "hybrid" });
    expect(parsePublicSearch({ work: "anywhere" })).toMatchObject({ work: null });
    expect(parsePublicSearch({ where: "mars" }).where).toBeNull();
  });
});

describe("way of working", () => {
  it("counts jobs that only give a city as on-site", async () => {
    const { arrangementsFor } = await import("@/server/public/search");
    expect(arrangementsFor("on_site")).toEqual(["on_site", "unspecified"]);
    expect(arrangementsFor("remote")).toEqual(["remote"]);
    expect(arrangementsFor(null)).toBeNull();
  });
});
