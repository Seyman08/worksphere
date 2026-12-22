import { describe, expect, it } from "vitest";
import { followUpMessage, needsNudge, waitingSince } from "@/lib/follow-up";

const DAY = 86_400_000;
const now = Date.parse("2026-12-22T09:00:00Z");
const ago = (d: number) => new Date(now - d * DAY).toISOString();
const app = (days: number, nudged: string | null = null, status = "applied") => ({ kind: "employment" as const, status, applied_at: ago(days), proposal_submitted_at: null, followup_nudged_at: nudged });

describe("follow-up nudges", () => {
  it("nudges after 7 days, again at 14, and then stops", () => {
    expect(needsNudge(app(5), now)).toBe(false);
    expect(needsNudge(app(7), now)).toBe(true);
    expect(needsNudge(app(10, ago(3)), now)).toBe(false);
    expect(needsNudge(app(14, ago(7)), now)).toBe(true);
    expect(needsNudge(app(21, ago(0.5)), now)).toBe(false);
    expect(needsNudge(app(40), now)).toBe(false);
  });
  it("only while it's still waiting for a reply", () => {
    expect(needsNudge(app(8, null, "interview"), now)).toBe(false);
    expect(waitingSince({ kind: "freelance", status: "proposal_submitted", applied_at: null, proposal_submitted_at: ago(3) })).toBe(ago(3));
  });
  it("writes a polite message with their details", () => {
    const m = followUpMessage({ kind: "employment", status: "applied", title: "WordPress Developer", organisation_name: "Acme", contact_name: "Ada Obi", applied_at: ago(8), proposal_submitted_at: null, your_name: "Nathan" }, now);
    expect(m.subject).toBe("Following up on my application: WordPress Developer");
    expect(m.body).toContain("Hi Ada,");
    expect(m.body).toContain("WordPress Developer role at Acme last week");
    expect(m.body.endsWith("Nathan")).toBe(true);
  });
});

import { freeModeAiAllowance } from "@/lib/limits";
describe("free mode AI allowance", () => {
  it("is 20 a month unless set", () => {
    expect(freeModeAiAllowance({})).toBe(20);
    expect(freeModeAiAllowance({ FREE_AI_MONTHLY: "50" })).toBe(50);
    expect(freeModeAiAllowance({ FREE_AI_MONTHLY: "nonsense" })).toBe(20);
  });
});
