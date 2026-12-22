import { describe, expect, it, vi } from "vitest";
import { allowedExtensionOrigin, bearerToken, corsHeaders, extensionSaveSchema, splitName, toSubmitInput } from "@/lib/extension";
import { submitOpportunitySchema } from "@/lib/validation/discovery";

vi.mock("server-only", () => ({}));

describe("extension connection", () => {
  it("only lets browser extensions call the API from a browser", () => {
    expect(allowedExtensionOrigin("chrome-extension://abcdefghijklmnopabcdefghijklmnop")).toBeTruthy();
    expect(allowedExtensionOrigin("moz-extension://1234abcd-12ab-34cd-56ef-1234567890ab")).toBeTruthy();
    expect(allowedExtensionOrigin("https://evil.example")).toBeNull();
    expect(allowedExtensionOrigin(null)).toBeNull();
    expect(corsHeaders("https://evil.example")["Access-Control-Allow-Origin"]).toBeUndefined();
  });
  it("reads only well-formed connection codes", () => {
    const code = `wsx_${"a".repeat(43)}`;
    expect(bearerToken(`Bearer ${code}`)).toBe(code);
    expect(bearerToken("Bearer eyJhbGciOi.supabase.jwt")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });
  it("stores only a hash of the code", async () => {
    const { hashToken } = await import("@/server/extension/auth");
    const h = hashToken("wsx_secret");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain("secret");
  });
});

describe("saving a page", () => {
  it("uses the same rules as adding a job on the website", () => {
    const save = extensionSaveSchema.parse({ url: "https://jobs.example.com/123", title: "  Campaign Strategist ", organisation_name: "Bloom", deadline: "2027-01-31", category: "employment" });
    const v = submitOpportunitySchema.parse(toSubmitInput(save));
    expect(v).toMatchObject({ title: "Campaign Strategist", organisation_name: "Bloom", url: "https://jobs.example.com/123", deadline: "2027-01-31T23:59:59Z", arrangement: "unspecified" });
  });
  it("refuses non-web addresses and missing titles", () => {
    expect(extensionSaveSchema.safeParse({ url: "javascript:alert(1)", title: "x" }).success).toBe(false);
    expect(extensionSaveSchema.safeParse({ url: "chrome://settings", title: "x" }).success).toBe(false);
    expect(extensionSaveSchema.safeParse({ url: "https://a.example", title: "" }).success).toBe(false);
  });
  it("splits names for forms that ask for first and last", () => {
    expect(splitName("Oluwaseyi Oyekale")).toEqual({ first: "Oluwaseyi", last: "Oyekale" });
    expect(splitName("Mary Jane Watson")).toEqual({ first: "Mary Jane", last: "Watson" });
    expect(splitName("Cher")).toEqual({ first: "Cher", last: "" });
  });
});

describe("freelance marketplaces", () => {
  it("treats Twine like a platform, not the employer, when matching emails", async () => {
    const { decideEmail } = await import("@/lib/email-intel");
    const targets = [{ id: "a1", title: "Brand strategist", organisation_name: "Twine", contact_email: null }];
    const d = decideEmail(
      { fromEmail: "notifications@twine.net", subject: "New message about your proposal", text: "The client replied to your proposal." } as never,
      targets as never,
    );
    // twine.net alone must not count as the company's own email address
    expect(d.match?.reason ?? "").not.toMatch(/domain/i);
  });
});
