import { describe, expect, it } from "vitest";
import { cleanRoleTitle, matchBoost } from "@/lib/match-boost";
import { scoreMatch, type MatchOpportunity, type MatchProfile } from "@/lib/matching";

const profile: MatchProfile = {
  skills: ["WordPress", "PHP", "HTML", "CSS"],
  preferredTitles: ["Frontend Developer"],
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
const job: MatchOpportunity = {
  title: "(PH) WordPress Developer (Elementor) - Remote",
  category: "employment",
  arrangement: "remote",
  country: null,
  location_text: "Remote",
  skills: ["WordPress", "PHP", "Elementor", "WooCommerce", "JavaScript"],
  employment_type: "full_time",
  salary_min: null,
  salary_max: null,
  salary_currency: null,
  salary_period: null,
  seniority: "mid",
  experience_years_min: 2,
  sponsorship_available: null,
  hourly_min: null,
  hourly_max: null,
  freelance_currency: null,
};

describe("raise my match", () => {
  it("cleans job titles into a role name", () => {
    expect(cleanRoleTitle("(PH) WordPress Developer (Elementor) - Remote")).toBe("WordPress Developer");
    expect(cleanRoleTitle("Senior Data Analyst | Kuda")).toBe("Senior Data Analyst");
  });

  it("lists the missing skills and the role, and how high the score can go", () => {
    const b = matchBoost(profile, job);
    expect(b.missingSkills).toEqual(["Elementor", "WooCommerce", "JavaScript"]);
    expect(b.roleToAdd).toBe("WordPress Developer");
    expect(b.score).toBeLessThan(b.best!);
    // "Remote" without saying it can hire in Nigeria can't be a best match, however good the skills.
    expect(b.best).toBe(79);
  });

  it("can reach 100% once the job is open to Nigeria and every box ticks", () => {
    const open = { ...job, location_text: "Remote (worldwide)" };
    const b = matchBoost(profile, open);
    expect(b.best).toBe(100);
  });

  it("really raises the score when they add skills they have", () => {
    const before = scoreMatch(profile, job).score!;
    const after = scoreMatch({ ...profile, skills: [...profile.skills, "Elementor", "WooCommerce"] }, job).score!;
    expect(after).toBeGreaterThan(before);
  });

  it("says what depends on the job, not the CV", () => {
    const b = matchBoost({ ...profile, arrangements: ["on_site"] }, job);
    expect(b.jobLimits.map((j) => j.key)).toContain("arrangement");
    expect(b.best).toBeLessThan(100);
  });
});

describe("tailored CV skill coverage", async () => {
  const { skillCoverage } = await import("@/server/ai/generators");
  it("splits the job's skills into shown and missing", () => {
    const cv = { name: "A", contact: "", headline: "WordPress developer", summary: "Built WooCommerce shops", experience: [], skills: ["WordPress", "PHP"], education: [], certifications: [], portfolio: [] };
    const r = skillCoverage(cv, ["WordPress", "WooCommerce", "Elementor", "PHP"]);
    expect(r.covered.sort()).toEqual(["PHP", "WooCommerce", "WordPress"]);
    expect(r.missing).toEqual(["Elementor"]);
  });
});
