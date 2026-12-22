import { describe, expect, it } from "vitest";
import { applySchema, hiringError, postPrice, postSchema } from "@/lib/hiring";

const base = {
  title: "Campaign Strategist",
  category: "employment",
  company_name: "Glow Beauty",
  company_website: "",
  description: "We need a campaign strategist to plan and run our spring launch across TikTok and Instagram.",
  arrangement: "remote",
  country: "GB",
  location_text: "",
  pay_min: "30,000",
  pay_max: "35000",
  pay_currency: "GBP",
  pay_period: "year",
  deadline: "",
  cover_letter: "optional",
  accepts_proposals: false,
  questions: [{ prompt: "Do you have the right to work in the UK?", kind: "yes_no", required: true }],
};

describe("job post form", () => {
  it("accepts a normal post and cleans up numbers and blanks", () => {
    const r = postSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.pay_min).toBe(30000);
    expect(r.data.company_website).toBeNull();
    expect(r.data.deadline).toBeNull();
  });

  it("explains what's wrong", () => {
    const r = postSchema.safeParse({ ...base, description: "short", pay_min: "50000", pay_currency: "", company_website: "http://insecure.example" });
    expect(r.success).toBe(false);
    if (r.success) return;
    const paths = r.error.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["description", "pay_max", "pay_currency", "company_website"]));
  });

  it("limits screening questions to 10", () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ prompt: `Question number ${i}`, kind: "text", required: false }));
    expect(postSchema.safeParse({ ...base, questions: many }).success).toBe(false);
  });
});

describe("applying", () => {
  it("needs a real post id and whole delivery days", () => {
    expect(applySchema.safeParse({ post_id: "nope" }).success).toBe(false);
    expect(applySchema.safeParse({ post_id: crypto.randomUUID(), proposal_days: "2.5" }).success).toBe(false);
    const ok = applySchema.safeParse({ post_id: crypto.randomUUID(), cv_version_id: "", proposal_amount: "1,200", proposal_days: "14" });
    expect(ok.success && ok.data).toMatchObject({ cv_version_id: null, proposal_amount: 1200, proposal_days: 14 });
  });
});

describe("price and messages", () => {
  it("defaults to £29 and can be changed", () => {
    expect(postPrice({}).label).toBe("£29");
    expect(postPrice({ JOB_POST_PRICE_PENCE: "4950" }).label).toBe("£49.50");
    expect(postPrice({ JOB_POST_PRICE_PENCE: "5" }).amount).toBe(2900); // too low to be real
  });

  it("maps database codes to friendly text without mixing similar ones up", () => {
    expect(hiringError("cv_not_found")).toBe("Choose one of your own CVs.");
    expect(hiringError("not_found")).toMatch(/couldn't find/);
    expect(hiringError("something odd")).toMatch(/try again/);
  });
});
