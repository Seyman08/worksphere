import { describe, expect, it } from "vitest";
import { scoreMatch, type MatchOpportunity, type MatchProfile } from "@/lib/matching";

const profile: MatchProfile = {
  skills: ["React", "TypeScript", "Next.js", "CSS"], preferredTitles: ["Frontend Developer"], yearsExperience: 3, careerLevel: "mid",
  arrangements: ["remote", "hybrid"], employmentTypes: ["full_time"], country: "GB", desiredLocations: ["London"], willingToRelocate: false,
  salaryMin: 50000, salaryCurrency: "GBP", salaryPeriod: "year", hourlyRateMin: null, needsSponsorship: null,
};
const opp: MatchOpportunity = {
  title: "Senior Frontend Developer", category: "employment", arrangement: "remote", country: null, location_text: "Worldwide",
  skills: ["React", "TypeScript", "GraphQL"], seniority: "senior", experience_years_min: 5, salary_max: 70000, salary_currency: "GBP", salary_period: "year",
};

describe("scoreMatch", () => {
  it("explains a strong skills match with the user's real skills", () => {
    const r = scoreMatch(profile, opp);
    const skills = r.factors.find((f) => f.key === "skills")!;
    expect(skills.detail).toContain("React, TypeScript (2 of 3 listed)");
    expect(skills.detail).toContain("GraphQL");
    expect(r.score).toBeGreaterThan(50);
  });

  it("explains an experience gap in plain words", () => {
    const r = scoreMatch(profile, opp);
    expect(r.factors.find((f) => f.key === "experience")!.detail).toBe("Asks for 5 years of experience and your profile indicates 3.");
  });

  it("never counts missing listing information against the user", () => {
    const sparse: MatchOpportunity = { ...opp, experience_years_min: null, seniority: null, salary_max: null };
    const full = scoreMatch(profile, opp);
    const r = scoreMatch(profile, sparse);
    expect(r.factors.filter((f) => f.status === "unknown").map((f) => f.key)).toEqual(expect.arrayContaining(["experience", "seniority", "pay"]));
    // Removing the experience gap (unknown) can only help, never hurt.
    expect(r.score!).toBeGreaterThanOrEqual(full.score!);
  });

  it("refuses to score when almost nothing is known", () => {
    const empty: MatchProfile = { ...profile, skills: [], preferredTitles: [], arrangements: [], country: null, desiredLocations: [], yearsExperience: null, careerLevel: null, salaryMin: null };
    const r = scoreMatch(empty, { ...opp, arrangement: "unspecified", skills: [] });
    expect(r.score).toBeNull();
    expect(r.band).toBe("unknown");
  });

  it("doesn't compare pay across currencies", () => {
    const r = scoreMatch(profile, { ...opp, salary_currency: "USD" });
    expect(r.factors.find((f) => f.key === "pay")!.status).toBe("unknown");
  });

  it("flags sponsorship only for users who need it", () => {
    const onsite = { ...opp, arrangement: "on_site", country: "GB", location_text: "London", sponsorship_available: false };
    expect(scoreMatch(profile, onsite).factors.some((f) => f.key === "sponsorship")).toBe(false);
    const needs = scoreMatch({ ...profile, needsSponsorship: true }, onsite);
    expect(needs.factors.find((f) => f.key === "sponsorship")!.status).toBe("mismatch");
  });

  it("matches location by country or desired city", () => {
    const london = { ...opp, arrangement: "on_site", country: "GB", location_text: "London, UK" };
    expect(scoreMatch({ ...profile, arrangements: ["on_site"] }, london).factors.find((f) => f.key === "location")!.status).toBe("match");
    const lagos = { ...opp, arrangement: "on_site", country: "NG", location_text: "Lagos" };
    expect(scoreMatch(profile, lagos).factors.find((f) => f.key === "location")!.status).toBe("mismatch");
  });
});

describe("skill name variants", () => {
  it("treats 'WordPress' on a profile as matching 'WordPress development' in a listing", () => {
    const r = scoreMatch({ ...profile, skills: ["WordPress", "php"] }, { ...opp, skills: ["WordPress development", "PHP"] });
    expect(r.factors.find((f) => f.key === "skills")!.status).toBe("match");
  });
});
