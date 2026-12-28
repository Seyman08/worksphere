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

import { alertKeywords, alertMessage, titleFits } from "@/server/alerts/logic";

describe("alerts are for the role you typed", () => {
  it("uses the alert's name when it was saved without search words", () => {
    expect(alertKeywords("Wordpress Developer", "", "All listings")).toBe("Wordpress Developer");
    expect(alertKeywords("My alert", "wordpress", "“wordpress”")).toBe("wordpress");
    expect(alertKeywords("All listings", "", "All listings")).toBeNull();
    expect(alertKeywords("Remote", "", "Remote")).toBeNull();
  });

  it("counts a job only when its title says it's that role", () => {
    const k = "WordPress Developer";
    expect(titleFits("WordPress Developer (Elementor + Divi)", k)).toBe(true);
    expect(titleFits("Senior Web Developer – WordPress", k)).toBe(true);
    expect(titleFits("WordPress Engineer", k)).toBe(true);
    expect(titleFits("WordPress Development Lead", k)).toBe(true);
    expect(titleFits("Software Engineer", k)).toBe(false);
    expect(titleFits("Account Executive", k)).toBe(false);
    expect(titleFits("Frontend Developer", k)).toBe(false);
    expect(titleFits("Content Writer (WordPress)", k)).toBe(false);
  });

  it("other roles work the same way", () => {
    expect(titleFits("Product Designer", "designer")).toBe(true);
    expect(titleFits("Marketing Manager", "marketing manager")).toBe(true);
    expect(titleFits("Sales Manager", "marketing manager")).toBe(false);
    expect(titleFits("SEO Specialist", "SEO")).toBe(true);
    expect(titleFits("Senior Engineer", "SEO")).toBe(false);
  });

  it("says how many, and says so on a day with none", () => {
    expect(alertMessage("“WordPress Developer”", 3, 100, "daily")).toEqual({
      title: "3 new “WordPress Developer” jobs today",
      intro: "Worksphere found 100 new jobs in total today; these are the 3 for “WordPress Developer”.",
    });
    expect(alertMessage("“WordPress Developer”", 0, 100, "daily")).toEqual({
      title: "No new “WordPress Developer” jobs today",
      intro: "Worksphere found 100 new jobs in total today, but none were “WordPress Developer” roles. We'll check again tomorrow.",
    });
    expect(alertMessage("“WordPress Developer”", 0, 0, "weekly").intro).toContain("next Monday");
  });
});
