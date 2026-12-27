import { describe, expect, it } from "vitest";
import { parseDiscoverParams, toSearchArgs } from "@/lib/discovery-params";
import { mixByRegion, regionForCountry } from "@/lib/regions";

describe("regions", () => {
  it("suggests the right chip for where someone is", () => {
    expect(regionForCountry("NG")).toBe("ng");
    expect(regionForCountry("GB")).toBe("uk");
    expect(regionForCountry("KE")).toBe("africa");
    expect(regionForCountry("DE")).toBe("europe");
    expect(regionForCountry("IN")).toBe("asia");
    expect(regionForCountry("CA")).toBe("americas");
    expect(regionForCountry(null)).toBeNull();
  });

  it("mixes a list so every part of the world shows near the top", () => {
    const rows = [
      ...Array.from({ length: 5 }, (_, i) => ({ id: `us${i}`, country: "US", arrangement: "on_site", organisation_name: `Gov ${i}` })),
      { id: "ng", country: "NG", arrangement: "on_site", organisation_name: "Kuda" },
      { id: "gb", country: "GB", arrangement: "on_site", organisation_name: "Reed client" },
      { id: "rem", country: null, arrangement: "remote", organisation_name: "GitLab" },
    ];
    expect(mixByRegion(rows).slice(0, 4).map((r) => r.id)).toEqual(["ng", "gb", "rem", "us0"]);
    expect(mixByRegion(rows)).toHaveLength(8);
  });

  it("turns a region chip into the search filter", () => {
    expect(toSearchArgs(parseDiscoverParams({ region: "ng" })).p_countries).toEqual(["NG"]);
    expect(toSearchArgs(parseDiscoverParams({ region: "europe" })).p_countries).toContain("FR");
    expect(toSearchArgs(parseDiscoverParams({ region: "remote" })).p_arrangements).toEqual(["remote"]);
    // A chosen country wins over the chip.
    expect(toSearchArgs(parseDiscoverParams({ region: "europe", country: "KE" })).p_countries).toEqual(["KE"]);
    expect(toSearchArgs(parseDiscoverParams({})).p_countries).toBeNull();
  });
});

describe("Discover's On-site filter", () => {
  it("includes jobs that only give a city", () => {
    expect(toSearchArgs(parseDiscoverParams({ work: "on_site" })).p_arrangements).toEqual(["on_site", "unspecified"]);
    expect(toSearchArgs(parseDiscoverParams({ work: "hybrid" })).p_arrangements).toEqual(["hybrid"]);
  });
});
