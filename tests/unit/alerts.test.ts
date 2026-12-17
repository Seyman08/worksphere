import { describe, expect, it } from "vitest";
import { describeSearch, paramsFromQuery, toQueryString, toSearchArgs } from "@/lib/discovery-params";
import { savedSearchSchema } from "@/lib/validation/alerts";
import { alertEmail, freshForUser, isDue, type AlertListing } from "@/server/alerts/logic";

describe("saved search queries", () => {
  it("round-trips Discover filters, including repeated values", () => {
    const p = paramsFromQuery("q=wordpress&work=remote&work=hybrid&country=gb&source=reed");
    expect(p).toMatchObject({ q: "wordpress", work: ["remote", "hybrid"], country: "GB", source: ["reed"] });
    expect(paramsFromQuery(toQueryString(p).slice(1))).toEqual(p);
    expect(toSearchArgs(p)).toMatchObject({ p_query: "wordpress", p_arrangements: ["remote", "hybrid"], p_countries: ["GB"], p_source_keys: ["reed"] });
  });
  it("describes a search in plain words", () => {
    expect(describeSearch(paramsFromQuery("q=strategist&work=remote&country=GB"))).toBe("“strategist” · Remote · GB");
    expect(describeSearch(paramsFromQuery(""))).toBe("All listings");
  });
  it("drops page numbers and ignores junk", () => {
    expect(savedSearchSchema.parse({ name: "WP", query: "?q=wp&page=3" }).query).toBe("q=wp");
    expect(paramsFromQuery("work=underwater&posted=999").work).toEqual([]);
  });
});

describe("alert timing", () => {
  const now = new Date("2026-12-21T07:00:00Z"); // a Monday
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  it("runs instant alerts every time, daily ones about once a day, weekly ones on Mondays", () => {
    expect(isDue("instant", ago(1), now)).toBe(true);
    expect(isDue("daily", ago(2), now)).toBe(false);
    expect(isDue("daily", ago(23), now)).toBe(true);
    expect(isDue("weekly", ago(24 * 7), now)).toBe(true);
    expect(isDue("weekly", ago(24 * 7), new Date("2026-12-22T07:00:00Z"))).toBe(false);
    expect(isDue("weekly", null, now)).toBe(true);
  });
});

describe("what goes into an alert", () => {
  const rows: AlertListing[] = [
    { id: "old", title: "Old", organisation_name: null, discovered_at: "2026-12-01T00:00:00Z" },
    { id: "new", title: "WordPress Developer", organisation_name: "Acme", discovered_at: "2026-12-20T00:00:00Z" },
    { id: "theirs", title: "Private", organisation_name: null, discovered_at: "2026-12-20T00:00:00Z", is_user_submitted: true, submitted_by: "someone-else" },
    { id: "mine", title: "Mine", organisation_name: null, discovered_at: "2026-12-20T00:00:00Z", is_user_submitted: true, submitted_by: "me" },
  ];
  it("only includes new listings the user may see", () => {
    expect(freshForUser(rows, "me", "2026-12-10T00:00:00Z").map((r) => r.id)).toEqual(["new", "mine"]);
  });
  it("builds a safe email with links", () => {
    const e = alertEmail("Ada", "WP <jobs>", [rows[1]!], "https://w.example", "/discover?q=wp");
    expect(e.subject).toBe("1 new listing for “WP <jobs>”");
    expect(e.html).not.toContain("<jobs>");
    expect(e.text).toContain("https://w.example/discover/new");
  });
});
