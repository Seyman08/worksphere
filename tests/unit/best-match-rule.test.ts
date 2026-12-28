import { describe, expect, it } from "vitest";
import { isBestMatch, isCloseMatch, scoreMatch, type MatchOpportunity, type MatchProfile } from "@/lib/matching";

const me: MatchProfile = {
  skills: ["WordPress", "PHP", "HTML", "CSS", "JavaScript"],
  preferredTitles: ["WordPress Developer"],
  yearsExperience: 3,
  careerLevel: "mid",
  arrangements: ["remote"],
  employmentTypes: ["full_time"],
  country: "NG",
  desiredLocations: [],
  willingToRelocate: false,
  salaryMin: null,
  salaryCurrency: null,
  salaryPeriod: null,
  hourlyRateMin: null,
  needsSponsorship: false,
};
const job = (over: Partial<MatchOpportunity>): MatchOpportunity => ({
  title: "WordPress Developer",
  category: "employment",
  arrangement: "remote",
  country: null,
  location_text: "Remote (worldwide)",
  skills: ["WordPress", "PHP", "HTML", "CSS", "JavaScript"],
  employment_type: "full_time",
  salary_min: null,
  salary_max: null,
  salary_currency: null,
  salary_period: null,
  seniority: null,
  ...over,
});

describe("best match means every box ticks", () => {
  it("is a best match when skills, role, way of working and location all match", () => {
    const m = scoreMatch(me, job({}));
    expect(isBestMatch(m)).toBe(true);
    expect(m.score).toBeGreaterThanOrEqual(80);
  });

  it("is never a best match just because it's remote", () => {
    const m = scoreMatch(me, job({ title: "Customer Support Agent", skills: [] }));
    expect(isBestMatch(m)).toBe(false);
    expect(m.score).toBeLessThan(80);
  });

  it("needs 80% of the listed skills", () => {
    // 3 of 5 = 60%: not enough.
    const m = scoreMatch(me, job({ skills: ["WordPress", "PHP", "HTML", "React", "Node.js"] }));
    expect(m.factors.find((f) => f.key === "skills")!.status).toBe("partial");
    expect(isBestMatch(m)).toBe(false);
    expect(isCloseMatch(m)).toBe(true);
    // 4 of 5 = 80%: enough.
    expect(isBestMatch(scoreMatch(me, job({ skills: ["WordPress", "PHP", "HTML", "CSS", "React"] })))).toBe(true);
  });

  it("needs the role to match", () => {
    expect(isBestMatch(scoreMatch(me, job({ title: "Data Analyst" })))).toBe(false);
  });

  it("needs a remote job to hire where you live", () => {
    expect(isBestMatch(scoreMatch(me, job({ location_text: "Remote (USA Only)" })))).toBe(false);
    expect(isBestMatch(scoreMatch(me, job({ location_text: "Remote" })))).toBe(false);
    expect(isBestMatch(scoreMatch(me, job({ location_text: "Remote (107 countries, including Nigeria)" })))).toBe(true);
  });

  it("needs the way of working to match", () => {
    expect(isBestMatch(scoreMatch(me, job({ arrangement: "on_site", country: "NG", location_text: "Lagos, Nigeria" })))).toBe(false);
  });
});

import { roleRank } from "@/lib/matching";

describe("jobs for your roles come first, in the order of your roles", () => {
  const p = { preferredTitles: ["WordPress Developer", "Web Developer"] };
  it("puts your first role first, whatever the skills", () => {
    const titles = ["Web Developer", "Senior WordPress Developer", "WordPress Engineer", "Web Designer", "Frontend Developer (WordPress)"];
    const sorted = [...titles].sort((a, b) => roleRank(p, a) - roleRank(p, b));
    expect(sorted.slice(0, 2)).toEqual(["Senior WordPress Developer", "WordPress Engineer"]);
    expect(roleRank(p, "Web Developer")).toBeLessThan(roleRank(p, "Web Designer"));
    expect(roleRank(p, "Frontend Developer (WordPress)")).toBeLessThan(roleRank(p, "Web Designer"));
    expect(roleRank(p, "Account Executive")).toBe(1000);
  });
});
