import { describe, expect, it } from "vitest";
import { profileCompletion, type ProfileCompletionInput } from "@/lib/profile-completion";

const empty: ProfileCompletionInput = {
  fullName: null,
  headline: null,
  summary: null,
  country: null,
  preferredTitles: [],
  skillsCount: 0,
  experienceCount: 0,
  educationCount: 0,
  hasCv: false,
};

describe("profileCompletion", () => {
  it("is 0% for an empty profile and lists everything missing", () => {
    const r = profileCompletion(empty);
    expect(r.percent).toBe(0);
    expect(r.missing).toHaveLength(9);
  });

  it("is 100% for a complete profile", () => {
    const r = profileCompletion({
      fullName: "Ada",
      headline: "Engineer",
      summary: "x".repeat(60),
      country: "GB",
      preferredTitles: ["Engineer"],
      skillsCount: 5,
      experienceCount: 1,
      educationCount: 1,
      hasCv: true,
    });
    expect(r).toEqual({ percent: 100, missing: [] });
  });

  it("does not count a too-short summary or fewer than five skills", () => {
    const r = profileCompletion({ ...empty, summary: "short", skillsCount: 4 });
    expect(r.missing.map((m) => m.key)).toEqual(expect.arrayContaining(["summary", "skills"]));
  });
});
