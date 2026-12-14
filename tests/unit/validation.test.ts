import { describe, expect, it } from "vitest";
import { safeNextPath, signUpSchema, resetPasswordSchema } from "@/lib/validation/auth";
import { onboardingSchema } from "@/lib/validation/onboarding";

describe("safeNextPath", () => {
  it.each([
    ["/applications", "/applications"],
    ["/discover?q=react", "/discover?q=react"],
    [null, "/overview"],
    ["", "/overview"],
    ["https://evil.example", "/overview"],
    ["//evil.example", "/overview"],
    ["/\\evil.example", "/overview"],
    ["javascript:alert(1)", "/overview"],
  ])("%s -> %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe("signUpSchema", () => {
  const valid = {
    fullName: "Ada Lovelace",
    email: "  Ada@Example.com ",
    password: "Correct-horse1",
    confirmPassword: "Correct-horse1",
    acceptTerms: true,
  };

  it("accepts valid input and normalises the email", () => {
    const r = signUpSchema.parse(valid);
    expect(r.email).toBe("ada@example.com");
  });

  it("rejects weak passwords", () => {
    for (const password of ["short1A", "alllowercase123", "ALLUPPERCASE123", "NoNumbersHere"]) {
      expect(signUpSchema.safeParse({ ...valid, password, confirmPassword: password }).success, password).toBe(false);
    }
  });

  it("rejects mismatched passwords on the confirm field", () => {
    const r = signUpSchema.safeParse({ ...valid, confirmPassword: "Different-pass1" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["confirmPassword"]);
  });

  it("requires accepting the terms", () => {
    expect(signUpSchema.safeParse({ ...valid, acceptTerms: false }).success).toBe(false);
  });
});

describe("resetPasswordSchema", () => {
  it("requires matching strong passwords", () => {
    expect(resetPasswordSchema.safeParse({ password: "Abcdefghij1", confirmPassword: "Abcdefghij1" }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ password: "Abcdefghij1", confirmPassword: "x" }).success).toBe(false);
  });
});

describe("onboardingSchema", () => {
  it("splits, trims and caps preferred titles", () => {
    const r = onboardingSchema.parse({
      fullName: "Ada",
      primaryMode: "freelance",
      preferredTitles: " Designer , , Developer ," + ",x".repeat(20),
      arrangements: ["remote"],
      country: "gb",
    });
    expect(r.preferredTitles.slice(0, 2)).toEqual(["Designer", "Developer"]);
    expect(r.preferredTitles).toHaveLength(10);
    expect(r.country).toBe("GB");
  });

  it("requires a work mode and rejects unknown ones", () => {
    expect(onboardingSchema.safeParse({ fullName: "A", preferredTitles: "", arrangements: [] }).success).toBe(false);
    expect(
      onboardingSchema.safeParse({ fullName: "A", primaryMode: "pirate", preferredTitles: "", arrangements: [] }).success,
    ).toBe(false);
  });

  it("rejects invalid country codes", () => {
    expect(
      onboardingSchema.safeParse({ fullName: "A", primaryMode: "multiple", preferredTitles: "", arrangements: [], country: "Nigeria" })
        .success,
    ).toBe(false);
  });
});
