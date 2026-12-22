import { describe, expect, it } from "vitest";
import { isRelevant, roleSpellings, rolesFromHeadline, scoreMatch, toMatchProfile } from "@/lib/matching";

const me = toMatchProfile({ headline: "Front end developer & WordPress developer", preferred_titles: [] }, ["React", "CSS", "WordPress"]);

describe("roles from a headline", () => {
  it("reads each role out of the headline", () => {
    expect(rolesFromHeadline("Front end developer & WordPress developer")).toEqual(["Front end developer", "WordPress developer"]);
    expect(rolesFromHeadline("I'm a UX designer | Freelance copywriter")).toEqual(["UX designer"]);
    expect(rolesFromHeadline(null)).toEqual([]);
  });
  it("uses headline roles as target roles", () => {
    expect(me.preferredTitles).toEqual(["Front end developer", "WordPress developer"]);
  });
});

describe("only the kind of work they're after", () => {
  it.each([
    ["Frontend Engineer", true],
    ["Senior Front-End Developer (React)", true],
    ["WordPress Developer", true],
    ["WP Theme Developer", true],
    ["React Developer", true],
    ["Senior Pre-Sales and Solution Consultant", false],
    ["Salesforce Developer", false],
    ["Backend Engineer (Go)", false],
  ])("%s → %s", (title, ok) => {
    expect(isRelevant(me, title)).toBe(ok);
  });
  it("counts the role as matched across spellings", () => {
    const m = scoreMatch(me, { title: "Frontend Engineer", category: "employment", arrangement: "remote", country: null, location_text: null, skills: ["React"] });
    expect(m.factors.find((f) => f.key === "title")?.status).toBe("match");
  });
  it("with no roles or skills, everything counts", () => {
    expect(isRelevant(toMatchProfile(null, []), "Anything")).toBe(true);
  });
});

describe("search spellings", () => {
  it("also searches the other ways a role is written", () => {
    expect(roleSpellings("Front end developer")).toEqual(expect.arrayContaining(["front end developer", "frontend developer", "front end engineer", "frontend engineer"]));
  });
});

import { titleTier } from "@/lib/matching";
describe("what you typed comes first", () => {
  it("ranks the exact role above jobs that only mention it", () => {
    expect(titleTier("wordpress developer", "Senior WordPress Developer")).toBe(3);
    expect(titleTier("wordpress developer", "WordPress Engineer (WooCommerce)")).toBe(3);
    expect(titleTier("front end developer", "Frontend Engineer")).toBe(3);
    expect(titleTier("wordpress developer", "Developer, WordPress sites")).toBe(2);
    expect(titleTier("wordpress developer", "WordPress Specialist")).toBe(1);
    expect(titleTier("wordpress developer", "Business Developer")).toBe(0);
    expect(titleTier("wordpress developer", "Partner Engineer, Certified Integrators")).toBe(0);
  });
});
