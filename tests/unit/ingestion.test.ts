import { describe, expect, it } from "vitest";
import { ADAPTERS } from "@/server/ingestion/adapters";
import { dedupeKey, detectCategory, detectCountry, detectExperienceYears, detectSponsorship, htmlToText } from "@/server/ingestion/normalise";
import { extractSkills } from "@/server/ingestion/skills";
import { toIngestItem } from "@/server/ingestion/transform";
import * as fx from "../fixtures/sources";

const noLog = () => {};
const router = (routes: Record<string, unknown>) => async (url: string) => {
  const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
  if (!hit) throw new Error(`Unexpected URL ${url}`);
  return typeof hit[1] === "function" ? (hit[1] as (u: string) => unknown)(url) : hit[1];
};

describe("normalisation helpers", () => {
  it("turns HTML (including double-encoded HTML) into safe plain text", () => {
    expect(htmlToText("<p>Hi &amp; welcome</p><ul><li>One</li><li>Two</li></ul><script>alert(1)</script>")).toBe("Hi & welcome\n\n• One\n• Two");
    expect(htmlToText("&lt;p&gt;Encoded&lt;/p&gt;")).toBe("Encoded");
    expect(htmlToText("")).toBeNull();
  });

  it("detects countries from names, aliases and cities", () => {
    expect(detectCountry("London, UK")).toBe("GB");
    expect(detectCountry("Remote (US)")).toBe("US");
    expect(detectCountry("Lagos")).toBe("NG");
    expect(detectCountry("Papua New Guinea")).toBe("PG");
    expect(detectCountry("Remote - European Union")).toBeNull();
    expect(detectCountry("Anywhere")).toBeNull();
  });

  it("classifies categories conservatively", () => {
    expect(detectCategory("Software Engineering Intern", null)).toBe("internship");
    expect(detectCategory("Graduate Programme 2027", null)).toBe("graduate_programme");
    expect(detectCategory("Account Executive", "Contract")).toBe("contract");
    expect(detectCategory("Freelance Illustrator", null)).toBe("freelance");
    expect(detectCategory("Product Designer", "Full-time")).toBe("employment");
  });

  it("only reads experience and sponsorship from clear statements", () => {
    expect(detectExperienceYears("You have 5+ years of experience with React")).toBe(5);
    expect(detectExperienceYears("Founded 10 years ago")).toBeNull();
    expect(detectSponsorship("We are unable to offer visa sponsorship.")).toBe(false);
    expect(detectSponsorship("Visa sponsorship is available")).toBe(true);
    expect(detectSponsorship("Great team")).toBeNull();
  });

  it("gives the same key to the same job from different sources", () => {
    expect(dedupeKey("Senior React Developer", "Acme", "remote", null, null)).toBe(dedupeKey("Senior React Developer (Remote)", "Acme Inc.", "remote", "US", null));
    expect(dedupeKey("Senior React Developer", "Acme", "remote", null, null)).not.toBe(dedupeKey("Senior React Developer", "Other", "remote", null, null));
  });

  it("extracts skills from tags and text without guessing ambiguous words", () => {
    const skills = extractSkills("Backend role", "Use C# and .NET, Next.js, PostgreSQL. Go fast, swift delivery.", ["k8s", "nonsense"]);
    expect(skills).toEqual(expect.arrayContaining(["Kubernetes", "C#", ".NET", "Next.js", "PostgreSQL"]));
    expect(skills).not.toContain("Go");
    expect(skills).not.toContain("Swift");
  });
});

describe("adapters", () => {
  it("Remote OK: skips the legal notice and malformed jobs, links back to Remote OK", async () => {
    const out = await ADAPTERS.remoteok!.fetchListings({}, router({ "https://remoteok.com/api": fx.remoteOkResponse }), noLog);
    expect(out.map((l) => l.externalId)).toEqual(["123", "125"]);
    expect(out[0]!.applyUrl).toBe("https://remoteok.com/remote-jobs/123");
    expect(out[0]!.salary).toEqual({ min: 90000, max: 120000, currency: "USD", period: "year" });
    expect(out[1]!.salary).toBeNull();
  });

  it("Jobicy: follows the cursor and keeps expiry dates", async () => {
    const out = await ADAPTERS.jobicy!.fetchListings({}, router({
      "https://jobicy.com/api/jobs?count=100&cursor=abc": fx.jobicyPages[1],
      "https://jobicy.com/api/jobs?count=100": fx.jobicyPages[0],
    }), noLog);
    expect(out).toHaveLength(2);
    expect(out[0]!.expiresAt).toBe("2027-01-13T23:59:59.000Z");
    expect(out[0]!.applyUrl).toContain("jobicy.com/jobs/");
  });

  it("Greenhouse, Lever, Ashby, SmartRecruiters read their documented shapes", async () => {
    const gh = await ADAPTERS.greenhouse!.fetchListings({ boards: ["stripe"] }, router({ "https://boards-api.greenhouse.io/": fx.greenhouseResponse }), noLog);
    expect(gh.map((l) => l.externalId)).toEqual(["stripe:8172508", "stripe:8172509"]);

    const lv = await ADAPTERS.lever!.fetchListings({ sites: [{ slug: "spotify", name: "Spotify" }] }, router({ "https://api.lever.co/": fx.leverResponse }), noLog);
    expect(lv[0]).toMatchObject({ organisationName: "Spotify", hybrid: true, salary: { min: 90000, currency: "USD", period: "year" } });

    const ab = await ADAPTERS.ashby!.fetchListings({ boards: [{ id: "ashby", name: "Ashby" }] }, router({ "https://api.ashbyhq.com/": fx.ashbyResponse }), noLog);
    expect(ab).toHaveLength(1); // unlisted job skipped

    const sr = await ADAPTERS.smartrecruiters!.fetchListings({ companies: ["CoffeeLtd"] }, router({
      "https://api.smartrecruiters.com/v1/companies/CoffeeLtd/postings?": fx.smartRecruitersList,
      "https://api.smartrecruiters.com/v1/companies/CoffeeLtd/postings/743999": fx.smartRecruitersDetail,
    }), noLog);
    expect(sr[0]).toMatchObject({ title: "Barista", countryHint: "GB", city: "Manchester" });
  });

  it("keeps going when one board fails, and reports which one", async () => {
    const failed: string[] = [];
    const out = await ADAPTERS.greenhouse!.fetchListings(
      { boards: ["missing", "stripe"] },
      async (u) => {
        if (u.includes("/missing/")) throw new Error("404");
        return fx.greenhouseResponse;
      },
      noLog,
      (_m, board) => failed.push(board ?? ""),
    );
    expect(failed).toEqual(["missing"]);
    expect(out).toHaveLength(2);
  });

  it("rejects unsafe board identifiers instead of building URLs from them", async () => {
    const calls: string[] = [];
    await ADAPTERS.greenhouse!.fetchListings({ boards: ["../../evil", "ok_board"] }, async (u) => (calls.push(u), { jobs: [] }), noLog);
    expect(calls).toEqual(["https://boards-api.greenhouse.io/v1/boards/ok_board/jobs?content=true"]);
  });
});

describe("toIngestItem", () => {
  it("builds a complete, honest payload", async () => {
    const [listing] = await ADAPTERS.remoteok!.fetchListings({}, router({ "https://remoteok.com/api": fx.remoteOkResponse }), noLog);
    const item = toIngestItem(listing!)!;
    expect(item.opportunity).toMatchObject({ category: "employment", arrangement: "remote", title: "Senior React Developer", organisation_name: "Acme" });
    expect(item.opportunity.description).toContain('• Ship "fast"');
    expect(item.employment).toMatchObject({ seniority: "senior", experience_years_min: 5, sponsorship_available: null, salary_currency: "USD" });
    expect(item.skills).toEqual(expect.arrayContaining(["React", "TypeScript", "Node.js"]));
  });

  it("classifies a SmartRecruiters barista job as part-time on-site in GB", async () => {
    const [listing] = await ADAPTERS.smartrecruiters!.fetchListings({ companies: ["CoffeeLtd"] }, router({
      "https://api.smartrecruiters.com/v1/companies/CoffeeLtd/postings?": fx.smartRecruitersList,
      "https://api.smartrecruiters.com/v1/companies/CoffeeLtd/postings/743999": fx.smartRecruitersDetail,
    }), noLog);
    const item = toIngestItem(listing!)!;
    expect(item.opportunity).toMatchObject({ arrangement: "on_site", country: "GB", city: "Manchester" });
    expect(item.employment?.employment_type).toBe("part_time");
    expect(item.employment?.seniority).toBe("junior");
  });

  it("puts contract and internship listings in their own detail shapes", async () => {
    const [contract] = await ADAPTERS.lever!.fetchListings({ sites: ["spotify"] }, router({ "https://api.lever.co/": fx.leverResponse }), noLog);
    const c = toIngestItem(contract!)!;
    expect(c.opportunity.category).toBe("contract");
    expect(c.employment).toBeNull();
    expect(c.contract).toMatchObject({ rate_min: 90000, rate_currency: "USD" });

    const gh = await ADAPTERS.greenhouse!.fetchListings({ boards: ["stripe"] }, router({ "https://boards-api.greenhouse.io/": fx.greenhouseResponse }), noLog);
    const intern = toIngestItem(gh[1]!)!;
    expect(intern.opportunity).toMatchObject({ category: "internship", country: "GB" });
    expect(intern.internship?.stipend_min).toBeNull();
  });
});
