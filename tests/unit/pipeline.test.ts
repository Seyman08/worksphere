import { describe, expect, it } from "vitest";
import { toFormValues, withIsoDateTimes } from "@/components/forms/field-config";
import { calendarItems, closedStatuses, isValidStatus, monthGrid, statusDef } from "@/lib/pipeline";
import { communicationSchema, employmentRecordSchema, eventSchema, freelanceRecordSchema, interviewSchema, savedUpdateSchema } from "@/lib/validation/pipeline";
import { recordFields } from "@/components/pipeline/record-fields";

const blank = (kind: "employment" | "freelance") => toFormValues(recordFields(kind), null);

describe("pipeline config", () => {
  it("matches the statuses allowed by the database", () => {
    expect(isValidStatus("employment", "interview")).toBe(true);
    expect(isValidStatus("employment", "awarded")).toBe(false);
    expect(isValidStatus("freelance", "awarded")).toBe(true);
    expect(closedStatuses("employment")).toEqual(["offer", "rejected", "withdrawn", "no_response"]);
    expect(statusDef("freelance", "proposal_submitted").label).toBe("Proposal sent");
  });

  it("builds Monday-first month grids that cover the whole month", () => {
    const dec = monthGrid(2026, 12);
    expect(dec[0]![0]).toBe("2026-11-30"); // 1 Dec 2026 is a Tuesday
    expect(dec.flat()).toContain("2026-12-31");
    expect(dec.every((w) => w.length === 7)).toBe(true);
    const feb = monthGrid(2027, 2);
    expect(feb[0]![0]).toBe("2027-02-01"); // starts on a Monday
  });

  it("turns record dates into calendar entries, skipping blanks", () => {
    const items = calendarItems([
      {
        id: "a", title: "Designer", organisation_name: "Acme", applied_at: "2026-12-01T10:00:00Z", follow_up_at: "2026-12-08T09:00:00Z",
        proposal_submitted_at: null, interview_details: [{ at: "2026-12-05T14:00:00Z", kind: "Phone screen" }], deadline_at: null,
      },
    ]);
    expect(items.map((i) => [i.label, i.date.slice(0, 10)])).toEqual([
      ["Applied", "2026-12-01"],
      ["Phone screen", "2026-12-05"],
      ["Follow up", "2026-12-08"],
    ]);
    expect(items[0]!.title).toBe("Designer · Acme");
  });
});

describe("record validation", () => {
  it("accepts a blank-ish employment form with just a title", () => {
    const r = employmentRecordSchema.parse({ ...blank("employment"), title: "Barista", status: "preparing" });
    expect(r).toMatchObject({ title: "Barista", status: "preparing", applied_at: null, salary_expectation: null, contact_email: null });
  });

  it("rejects statuses from the other pipeline", () => {
    expect(employmentRecordSchema.safeParse({ ...blank("employment"), title: "X", status: "awarded" }).success).toBe(false);
    expect(freelanceRecordSchema.safeParse({ ...blank("freelance"), title: "X", status: "offer" }).success).toBe(false);
  });

  it("needs a currency when a freelance budget is given, and parses deliverables", () => {
    const base = { ...blank("freelance"), title: "Logo", status: "evaluating" };
    expect(freelanceRecordSchema.safeParse({ ...base, proposed_budget: "500" }).error?.issues[0]?.path).toEqual(["budget_currency"]);
    const ok = freelanceRecordSchema.parse({ ...base, proposed_budget: "500", budget_currency: "gbp", deliverables: "- Logo\n• Brand guide\n\n" });
    expect(ok).toMatchObject({ proposed_budget: 500, budget_currency: "GBP", deliverables: ["Logo", "Brand guide"] });
  });

  it("validates contact emails", () => {
    expect(employmentRecordSchema.safeParse({ ...blank("employment"), title: "X", status: "applied", contact_email: "not-an-email" }).success).toBe(false);
  });

  it("round-trips a saved record through the edit form", () => {
    const saved = employmentRecordSchema.parse({
      ...blank("employment"), title: "PM", status: "applied", organisation_name: "Acme", applied_at: "2026-12-01T10:00:00.000Z",
      salary_expectation: "45000", salary_currency: "GBP", notes: "Referred by Joy",
    });
    const fields = recordFields("employment");
    const again = employmentRecordSchema.parse(withIsoDateTimes(fields, toFormValues(fields, saved)));
    expect(again).toEqual(saved);
  });
});

describe("timeline, interview and message validation", () => {
  it("defaults an event's time to now and rejects junk event types", () => {
    expect(eventSchema.parse({ event_type: "note", title: "", detail: "", occurred_at: "" }).occurred_at).toMatch(/^\d{4}-/);
    expect(eventSchema.safeParse({ event_type: "DROP TABLE", title: "", detail: "", occurred_at: "" }).success).toBe(false);
  });

  it("requires a time and type for interviews", () => {
    expect(interviewSchema.safeParse({ at: "", kind: "Final", location: "", notes: "" }).success).toBe(false);
    expect(interviewSchema.parse({ at: "2026-12-20T13:00:00.000Z", kind: "Final", location: "", notes: "" }).at).toBe("2026-12-20T13:00:00.000Z");
  });

  it("only accepts known message directions and channels", () => {
    const base = { counterpart_name: "", counterpart_email: "", subject: "", body: "", occurred_at: "" };
    expect(communicationSchema.safeParse({ ...base, direction: "inbound", channel: "email" }).success).toBe(true);
    expect(communicationSchema.safeParse({ ...base, direction: "sideways", channel: "email" }).success).toBe(false);
  });

  it("parses saved-item updates", () => {
    expect(savedUpdateSchema.parse({ collection_id: "", priority: "1", notes: "", follow_up_at: "2026-12-20" })).toEqual({
      collection_id: null, priority: 1, notes: null, follow_up_at: "2026-12-20T09:00:00Z",
    });
    expect(savedUpdateSchema.safeParse({ collection_id: "abc", priority: "1", notes: "", follow_up_at: "" }).success).toBe(false);
    expect(savedUpdateSchema.safeParse({ collection_id: "", priority: "7", notes: "", follow_up_at: "" }).success).toBe(false);
  });
});
