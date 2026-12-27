import { describe, expect, it } from "vitest";
import { companyKey, remoteReach, replyLabel, scrubContact } from "@/lib/trust";

const job = (over: Partial<Parameters<typeof remoteReach>[0]> = {}) => ({ arrangement: "remote", country: null, location_text: null, description: null, ...over });

describe("company names", () => {
  it("matches the database's company_key", () => {
    expect(companyKey("Kuda Technologies Ltd")).toBe("kuda technologies");
    expect(companyKey("Moniepoint Inc.")).toBe("moniepoint");
    expect(companyKey("The Flex")).toBe("flex");
  });
});

describe("employer reply score", () => {
  it("labels how often members heard back", () => {
    expect(replyLabel({ applicants: 10, replied: 7, medianDays: 5 })).toMatchObject({ tone: "good", title: "Usually replies" });
    expect(replyLabel({ applicants: 10, replied: 4, medianDays: 20 }).detail).toContain("about 3 weeks");
    expect(replyLabel({ applicants: 10, replied: 1, medianDays: null })).toMatchObject({ tone: "low", title: "Rarely replies" });
  });
});

describe("can they pay you in Nigeria?", () => {
  it("says yes when the listing names Nigeria or is worldwide", () => {
    expect(remoteReach(job({ location_text: "Remote (107 countries, including Nigeria and Kenya)" }), "NG")?.verdict).toBe("yes");
    expect(remoteReach(job({ location_text: "Remote, worldwide" }), "NG")?.verdict).toBe("yes");
    expect(remoteReach(job({ location_text: "Remote (EMEA)" }), "NG")?.verdict).toBe("yes");
  });

  it("says no for US-only or another country", () => {
    expect(remoteReach(job({ location_text: "Remote (USA Only)", description: "Must be authorized to work in the US." }), "NG")).toMatchObject({ verdict: "no", title: "Only hires in the US" });
    expect(remoteReach(job({ location_text: "Remote (South Africa)", country: "ZA" }), "NG")?.verdict).toBe("no");
  });

  it("explains how you'd be paid", () => {
    expect(remoteReach(job({ location_text: "Remote", description: "We hire globally through Deel." }), "NG")?.how).toContain("Deel");
    expect(remoteReach(job({ location_text: "Remote", description: "This is an independent contractor role." }), "NG")?.how).toContain("invoice");
  });

  it("says when the listing doesn't say", () => {
    expect(remoteReach(job({ location_text: "Remote" }), "NG")?.verdict).toBe("check");
    expect(remoteReach(job({ arrangement: "on_site" }), "NG")).toBeNull();
  });
});

describe("shared text", () => {
  it("removes emails and phone numbers", () => {
    expect(scrubContact("Call 0803 123 4567 or mail hr@kuda.com")).toBe("Call [number removed] or mail [email removed]");
  });
});
