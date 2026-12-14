import { describe, expect, it } from "vitest";
import { toFormValues } from "@/components/forms/field-config";
import { sniffImageType } from "@/lib/image";
import { withinLimit } from "@/lib/limits";
import { splitList } from "@/lib/validation/fields";
import {
  experienceSchema,
  normaliseSkillName,
  personalSchema,
  professionalSchema,
  variantSchema,
} from "@/lib/validation/profile";
import { RECORD_FIELDS, professionalFields } from "@/app/(app)/profile/profile-fields";
import { RECORD_SCHEMAS, RECORD_KINDS } from "@/lib/validation/profile";

const blankProfessional = Object.fromEntries(professionalFields.map((f) => [f.name, f.type === "multicheck" ? [] : ""]));

describe("field helpers", () => {
  it("splits lists, trims, de-duplicates case-insensitively", () => {
    expect(splitList(" React, react ,  Next.js,, TypeScript\nNode ")).toEqual(["React", "Next.js", "TypeScript", "Node"]);
  });

  it("normalises skill names", () => {
    expect(normaliseSkillName("  React.JS   Native ")).toBe("react.js native");
  });
});

describe("professionalSchema", () => {
  it("keeps unanswered questions as null instead of 'no'", () => {
    const r = professionalSchema.parse(blankProfessional);
    expect(r.needs_sponsorship).toBeNull();
    expect(r.willing_to_relocate).toBeNull();
    expect(r.salary_min).toBeNull();
  });

  it("parses yes/no answers", () => {
    const r = professionalSchema.parse({ ...blankProfessional, needs_sponsorship: "yes", willing_to_relocate: "no" });
    expect(r.needs_sponsorship).toBe(true);
    expect(r.willing_to_relocate).toBe(false);
  });

  it("rejects a salary range that runs backwards, or a salary with no currency", () => {
    const backwards = professionalSchema.safeParse({ ...blankProfessional, salary_min: "50000", salary_max: "40000", salary_currency: "GBP" });
    expect(backwards.error?.issues[0]?.path).toEqual(["salary_max"]);
    const noCurrency = professionalSchema.safeParse({ ...blankProfessional, salary_min: "50000" });
    expect(noCurrency.error?.issues[0]?.path).toEqual(["salary_currency"]);
  });

  it("rejects unknown work arrangements", () => {
    expect(professionalSchema.safeParse({ ...blankProfessional, preferred_arrangements: ["moon"] }).success).toBe(false);
  });
});

describe("personalSchema", () => {
  it("rejects malformed phone numbers and countries", () => {
    const base = { headline: "", phone: "", country: "", city: "", location_text: "", time_zone: "", summary: "" };
    expect(personalSchema.safeParse({ ...base, phone: "+44 7700 900000" }).success).toBe(true);
    expect(personalSchema.safeParse({ ...base, phone: "call me" }).success).toBe(false);
    expect(personalSchema.safeParse({ ...base, country: "Nigeria" }).success).toBe(false);
    expect(personalSchema.parse({ ...base, country: "ng" }).country).toBe("NG");
  });
});

describe("experienceSchema", () => {
  const base = {
    organisation: "Acme",
    job_title: "Developer",
    employment_type: "full_time",
    is_freelance: false,
    location_text: "",
    start_date: "2022-01-01",
    end_date: "2023-06-30",
    is_current: false,
    responsibilities: "",
    achievements: "- Shipped the app\n• Cut costs 20%\n\n",
    skills_used: "React, TypeScript",
  };

  it("parses achievements one per line, stripping bullets", () => {
    expect(experienceSchema.parse(base).achievements).toEqual(["Shipped the app", "Cut costs 20%"]);
  });

  it("requires an end date unless the role is current, and never both", () => {
    expect(experienceSchema.safeParse({ ...base, end_date: "" }).success).toBe(false);
    expect(experienceSchema.safeParse({ ...base, end_date: "", is_current: true }).success).toBe(true);
    expect(experienceSchema.safeParse({ ...base, is_current: true }).success).toBe(false);
  });

  it("rejects an end date before the start date", () => {
    expect(experienceSchema.safeParse({ ...base, end_date: "2021-01-01" }).success).toBe(false);
  });
});

describe("form round trip", () => {
  const rows = {
    experience: {
      organisation: "Red Clay", job_title: "Creative assistant", employment_type: "temporary", is_freelance: false,
      location_text: "Lagos", start_date: "2021-03-01", end_date: null, is_current: true, responsibilities: "Content",
      achievements: ["Grew Instagram 3x"], skills_used: ["Canva", "Copywriting"],
    },
    education: {
      institution: "University of Salford", qualification: "MSc", field_of_study: "Digital Marketing", start_date: "2026-09-01",
      completion_date: null, is_current: true, grade: null, coursework: ["Research Methods"],
    },
    certification: { name: "ACT Awareness", issuer: null, issue_date: "2025-05-01", expiry_date: null, credential_id: null, credential_url: "https://example.com/c" },
    portfolio: { title: "Brand site", description: null, role: "Designer", technologies: ["Figma"], project_url: null, repository_url: null, link_type: "website" },
  } as const;

  it.each(RECORD_KINDS)("%s: a saved row survives loading into the form and saving again unchanged", (kind) => {
    const row = rows[kind];
    const values = toFormValues(RECORD_FIELDS[kind], row);
    expect(RECORD_SCHEMAS[kind].schema.parse(values)).toEqual(row);
  });

  it("professional preferences survive a round trip, including unanswered fields", () => {
    const parsed = professionalSchema.parse({ ...blankProfessional, needs_sponsorship: "no", preferred_arrangements: ["remote"], industries: "Fashion, Beauty" });
    const again = professionalSchema.parse(toFormValues(professionalFields, parsed));
    expect(again).toEqual(parsed);
    expect(again.willing_to_relocate).toBeNull();
  });
});

describe("variantSchema", () => {
  it("only accepts UUIDs as included ids", () => {
    const base = { name: "Design", target_role: "", headline_override: "", summary_override: "", included_skill_ids: [], included_education_ids: [], included_portfolio_ids: [], is_default: false };
    expect(variantSchema.safeParse({ ...base, included_experience_ids: ["not-a-uuid"] }).success).toBe(false);
    expect(variantSchema.safeParse({ ...base, included_experience_ids: [crypto.randomUUID()] }).success).toBe(true);
  });
});

describe("plan limits", () => {
  it("allows up to the limit and treats a missing limit as not allowed", () => {
    expect(withinLimit({ profile_variants: 1 }, "profile_variants", 0)).toBe(true);
    expect(withinLimit({ profile_variants: 1 }, "profile_variants", 1)).toBe(false);
    expect(withinLimit({}, "profile_variants", 0)).toBe(false);
  });
});

describe("sniffImageType", () => {
  const pad = (b: number[]) => new Uint8Array([...b, ...new Array(12).fill(0)]);
  it("recognises real image headers and rejects others", () => {
    expect(sniffImageType(pad([0x89, 0x50, 0x4e, 0x47]))).toBe("png");
    expect(sniffImageType(pad([0xff, 0xd8, 0xff]))).toBe("jpg");
    expect(sniffImageType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
    expect(sniffImageType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImageType(pad([0x25, 0x50, 0x44, 0x46]))).toBeNull();
  });
});

describe("skill catalogue search", async () => {
  const { SKILL_CATALOGUE, searchSkills } = await import("@/lib/skills-catalogue");

  it("has no duplicate names", () => {
    const names = SKILL_CATALOGUE.map((s) => s.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("ranks exact and prefix matches first", () => {
    expect(searchSkills(SKILL_CATALOGUE, "react")[0]?.name).toBe("React");
    expect(searchSkills(SKILL_CATALOGUE, "can")[0]?.name).toBe("Canva");
  });

  it("matches words inside a name, case-insensitively", () => {
    const names = searchSkills(SKILL_CATALOGUE, "ADS", 20).map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(["Google Ads", "Meta Ads"]));
  });

  it("covers non-tech work too", () => {
    for (const q of ["bartending", "braiding", "nursing", "yoruba", "bookkeeping"])
      expect(searchSkills(SKILL_CATALOGUE, q).length, q).toBeGreaterThan(0);
  });

  it("returns nothing for an empty query and respects the limit", () => {
    expect(searchSkills(SKILL_CATALOGUE, "  ")).toEqual([]);
    expect(searchSkills(SKILL_CATALOGUE, "a", 5)).toHaveLength(5);
  });
});
