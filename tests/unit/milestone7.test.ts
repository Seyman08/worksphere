import { describe, expect, it, vi } from "vitest";
import { billingConfigured, planForPrice, priceIdFor, subscriptionToRow, type StripeSubscriptionLike } from "@/lib/billing";
import { classify, decideEmail, gmailQueryTerms, matchApplication, unwrapForwarded, type MatchTarget } from "@/lib/email-intel";
import { parseInbound, tokenFromAddress } from "@/lib/inbound-email";

vi.mock("server-only", () => ({}));

const env = {
  STRIPE_SECRET_KEY: "sk_test_x",
  STRIPE_WEBHOOK_SECRET: "whsec_x",
  STRIPE_PRICE_PRO_MONTHLY: "price_pro_m",
  STRIPE_PRICE_PRO_ANNUAL: "price_pro_y",
  STRIPE_PRICE_PREMIUM_MONTHLY: "price_prem_m",
};
const sub = (o: Partial<StripeSubscriptionLike> & { price?: string } = {}): StripeSubscriptionLike => ({
  id: "sub_1",
  status: "active",
  customer: "cus_1",
  cancel_at_period_end: false,
  metadata: { user_id: "u1" },
  items: { data: [{ price: { id: o.price ?? "price_pro_m" }, current_period_start: 1_800_000_000, current_period_end: 1_802_592_000 }] },
  ...o,
});

describe("billing", () => {
  it("maps Stripe prices to plans and back", () => {
    expect(priceIdFor("premium", "month", env)).toBe("price_prem_m");
    expect(priceIdFor("premium", "year", env)).toBeNull();
    expect(planForPrice("price_pro_y", env)).toEqual({ plan: "pro", interval: "year" });
    expect(planForPrice("price_unknown", env)).toBeNull();
    expect(billingConfigured(env)).toBe(true);
    expect(billingConfigured({ ...env, STRIPE_WEBHOOK_SECRET: "" })).toBe(false);
  });
  it("turns an active subscription into a paid plan with its period", () => {
    const row = subscriptionToRow(sub({ cancel_at_period_end: true }), env);
    expect(row).toMatchObject({ plan: "pro", status: "active", billing_interval: "month", cancel_at_period_end: true, provider_subscription_id: "sub_1", provider_customer_id: "cus_1" });
    expect(row.current_period_end).toBe(new Date(1_802_592_000_000).toISOString());
  });
  it("keeps the plan while a payment is late, and drops to Free when it ends", () => {
    expect(subscriptionToRow(sub({ status: "past_due" }), env)).toMatchObject({ plan: "pro", status: "past_due" });
    for (const status of ["canceled", "incomplete_expired", "incomplete", "paused"]) {
      expect(subscriptionToRow(sub({ status }), env)).toMatchObject({ plan: "free", status: "active", provider_subscription_id: null, provider_customer_id: "cus_1" });
    }
  });
  it("never grants a paid plan for a price it doesn't know", () => {
    expect(subscriptionToRow(sub({ price: "price_someone_elses" }), env).plan).toBe("free");
  });
});

describe("job emails", () => {
  it("classifies, with offers and rejections taking priority over interview words", () => {
    expect(classify({ subject: "Interview invitation – Marketing Assistant", text: "Please share your availability." }).classification).toBe("interview_invite");
    expect(classify({ subject: "Your application", text: "Thank you for interviewing. Unfortunately we will not be moving forward." }).classification).toBe("rejection");
    expect(classify({ subject: "Next steps", text: "We are delighted to offer you the role." }).classification).toBe("offer");
    expect(classify({ subject: "Coding challenge", text: "For the position, please complete the HackerRank test." }).classification).toBe("assessment");
    expect(classify({ subject: "Weekly newsletter", text: "Our best deals" }).classification).toBe("general");
    expect(classify({ subject: "Re: The role", text: "Sure, sounds good" }).classification).toBe("follow_up");
  });
  it("doesn't call everyday emails rejections or interviews", () => {
    expect(classify({ subject: "Your order", text: "Unfortunately your parcel is delayed." }).classification).toBe("general");
    expect(classify({ subject: "Next steps for your account", text: "Schedule a call with our team." }).classification).toBe("general");
    expect(classify({ subject: "Re: dinner", text: "ok" }).classification).toBe("general");
  });
  it("unwraps a Gmail forward to the original sender", () => {
    const m = unwrapForwarded({
      fromEmail: "me@gmail.com",
      fromName: "Me",
      subject: "Fwd: Interview at Acme",
      date: null,
      text: "FYI\n\n---------- Forwarded message ---------\nFrom: Jane Smith <jane@acme.com>\nDate: Mon, 14 Dec 2026 at 10:00\nSubject: Interview at Acme\nTo: <me@gmail.com>\n\nHi, we'd like to invite you to an interview.",
    });
    expect(m).toMatchObject({ forwarded: true, fromEmail: "jane@acme.com", fromName: "Jane Smith", subject: "Interview at Acme" });
    expect(m.text).toMatch(/^Hi, we'd like/);
  });
  it("leaves non-forwarded mail alone", () => {
    const m = { fromEmail: "a@b.com", fromName: null, subject: "Hi", text: "Hello", date: null };
    expect(unwrapForwarded(m)).toEqual({ ...m, forwarded: false });
  });

  const apps: MatchTarget[] = [
    { id: "acme", kind: "employment", title: "Marketing Assistant", organisation_name: "Acme Ltd", contact_email: "jane@acme.com", status: "applied" },
    { id: "globex", kind: "employment", title: "Social Media Manager", organisation_name: "Globex", contact_email: null, status: "applied" },
    { id: "initech", kind: "employment", title: "Social Media Manager", organisation_name: "Initech", contact_email: null, status: "applied" },
  ];
  const msg = (fromEmail: string, subject: string, text = "") => ({ fromEmail, fromName: null, subject, text, date: null });

  it("links confidently only when the sender is the saved contact", () => {
    expect(matchApplication(msg("jane@acme.com", "Hello"), apps)).toMatchObject({ id: "acme", confidence: "high" });
    expect(matchApplication(msg("hr@globex.com", "Your application"), apps)).toMatchObject({ id: "globex", confidence: "medium" });
  });
  it("doesn't guess when two applications match equally, or from generic senders", () => {
    expect(matchApplication(msg("no-reply@greenhouse-mail.io", "Social Media Manager application"), apps)).toBeNull();
    expect(matchApplication(msg("random@gmail.com", "Hello there"), apps)).toBeNull();
  });
});

describe("cross-referencing a connected inbox with tracked applications", () => {
  const tracked: MatchTarget[] = [
    { id: "strat", kind: "employment", title: "Campaign Strategist", organisation_name: "Bloom Agency", contact_email: null, status: "applied" },
    { id: "monzo", kind: "employment", title: "Marketing Assistant", organisation_name: "Monzo", contact_email: null, status: "applied" },
  ];
  const email = (fromEmail: string, subject: string, text: string) => ({ fromEmail, fromName: null, subject, text, date: null });

  it("keeps a job email about a tracked role and suggests it", () => {
    const d = decideEmail(email("no-reply@greenhouse-mail.io", "Your application for Campaign Strategist", "Thank you for applying. Unfortunately we won't be moving forward."), tracked);
    expect(d).toMatchObject({ keep: true, match: { id: "strat", confidence: "medium" } });
  });
  it("ignores emails that mention a tracked word but aren't about the application", () => {
    expect(decideEmail(email("news@marketingweek.com", "5 strategy tips", "Every campaign strategist should read this. Unfortunately…"), tracked).keep).toBe(false);
    // The bank's own newsletter isn't about the Monzo job application.
    expect(decideEmail(email("hello@monzo.com", "Your December statement", "Unfortunately your card payment failed."), tracked).keep).toBe(false);
  });
  it("ignores job emails about things you don't track", () => {
    expect(decideEmail(email("jobs@other.com", "Your application for Data Analyst", "Thank you for applying."), tracked).keep).toBe(false);
  });
  it("keeps the company's own job email even without the title", () => {
    expect(decideEmail(email("talent@monzo.com", "Interview invitation", "We'd like to invite you to interview for the role."), tracked)).toMatchObject({ keep: true, match: { id: "monzo" } });
  });
  it("builds a Gmail search from what you track", () => {
    expect(gmailQueryTerms(tracked)).toBe('("Bloom Agency" OR "Campaign Strategist" OR "Monzo" OR "Marketing Assistant")');
    expect(gmailQueryTerms([])).toBeNull();
  });
});

describe("inbound webhook payloads", () => {
  it("finds the user's token in the address", () => {
    expect(tokenFromAddress("abcdefghjkmn2345@in.example.com", "in.example.com")).toBe("abcdefghjkmn2345");
    expect(tokenFromAddress("Jobs <x+abcdefghjkmn2345@inbound.postmarkapp.com>", "in.example.com")).toBe("abcdefghjkmn2345");
    expect(tokenFromAddress("short@in.example.com", "in.example.com")).toBeNull();
    expect(tokenFromAddress("abcdefghjkmn2345@other.com", "in.example.com")).toBeNull();
  });
  it("reads Postmark's format", () => {
    const p = parseInbound(
      {
        FromFull: { Email: "Me@Gmail.com", Name: "Me" },
        Subject: "Fwd: x",
        TextBody: "body",
        MailboxHash: "abcdefghjkmn2345",
        MessageID: "pm-1",
        Headers: [{ Name: "Message-ID", Value: "<orig@mail>" }],
        Date: "Mon, 14 Dec 2026 10:00:00 +0000",
      },
      null,
    );
    expect(p).toMatchObject({ token: "abcdefghjkmn2345", fromEmail: "me@gmail.com", messageId: "<orig@mail>", text: "body" });
  });
  it("reads the generic format", () => {
    const p = parseInbound({ to: ["abcdefghjkmn2345@in.example.com"], from: "Jane <jane@acme.com>", subject: "Hi", text: "t" }, "in.example.com");
    expect(p).toMatchObject({ token: "abcdefghjkmn2345", fromEmail: "jane@acme.com" });
  });
});

describe("token encryption", () => {
  it("round-trips and rejects tampering", async () => {
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    const { decryptJson, encryptJson } = await import("@/server/crypto");
    const secret = { access_token: "a", refresh_token: "r", expires_at: 1 };
    const enc = encryptJson(secret);
    expect(enc).not.toContain("refresh");
    expect(decryptJson(enc)).toEqual(secret);
    const parts = enc.split(".");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decryptJson(parts.join("."))).toThrow();
    vi.unstubAllEnvs();
  });
});

describe("provider inbound addresses", () => {
  it("reads the token from a plus address on the provider's domain", () => {
    expect(tokenFromAddress("abc123+abcdefghjkmn2345@inbound.postmarkapp.com", "inbound.postmarkapp.com")).toBe("abcdefghjkmn2345");
  });
});
