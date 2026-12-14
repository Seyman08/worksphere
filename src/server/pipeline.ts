import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Interview, PipelineKind } from "@/lib/pipeline";

export type RecordRow = {
  id: string;
  kind: PipelineKind;
  title: string;
  organisation_name: string | null;
  status: string;
  custom_stage: string | null;
  application_url: string | null;
  contact_name: string | null;
  contact_email: string | null;
  notes: string | null;
  follow_up_at: string | null;
  outcome: string | null;
  applied_at: string | null;
  salary_expectation: number | null;
  salary_currency: string | null;
  cover_letter: string | null;
  interview_details: Interview[];
  description: string | null;
  original_budget: number | null;
  proposed_budget: number | null;
  budget_currency: string | null;
  payment_model: string | null;
  estimated_duration: string | null;
  deliverables: string[];
  proposal_content: string | null;
  proposal_url: string | null;
  proposal_submitted_at: string | null;
  actual_revenue: number | null;
  opportunity_id: string | null;
  created_at: string;
  updated_at: string;
  deadline_at: string | null;
};

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function normalise(r: Record<string, unknown>): RecordRow {
  const opp = (Array.isArray(r.opportunity) ? r.opportunity[0] : r.opportunity) as { deadline_at: string | null } | null;
  return {
    ...(r as unknown as RecordRow),
    salary_expectation: num(r.salary_expectation),
    original_budget: num(r.original_budget),
    proposed_budget: num(r.proposed_budget),
    actual_revenue: num(r.actual_revenue),
    interview_details: Array.isArray(r.interview_details) ? (r.interview_details as Interview[]) : [],
    deliverables: Array.isArray(r.deliverables) ? (r.deliverables as string[]) : [],
    deadline_at: opp?.deadline_at ?? null,
  };
}

const COLUMNS = "*, opportunity:opportunities(deadline_at)";

export async function loadRecords(userId: string, kind: PipelineKind): Promise<RecordRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("applications")
    .select(COLUMNS)
    .eq("user_id", userId)
    .eq("kind", kind)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(`Could not load records: ${error.message}`);
  return (data ?? []).map((r) => normalise(r as Record<string, unknown>));
}

export async function loadRecord(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const [{ data: record }, { data: events }, { data: comms }] = await Promise.all([
    supabase.from("applications").select(COLUMNS).eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle(),
    supabase.from("application_events").select("id, event_type, title, detail, from_status, to_status, origin, occurred_at").eq("application_id", id).order("occurred_at", { ascending: false }).limit(200),
    supabase.from("communication_records").select("id, direction, channel, counterpart_name, counterpart_email, subject, body, occurred_at, origin").eq("application_id", id).order("occurred_at", { ascending: false }).limit(200),
  ]);
  if (!record) return null;
  return {
    record: normalise(record as Record<string, unknown>),
    events: (events ?? []) as {
      id: string; event_type: string; title: string; detail: string | null; from_status: string | null; to_status: string | null; origin: string; occurred_at: string;
    }[],
    communications: (comms ?? []) as {
      id: string; direction: "inbound" | "outbound"; channel: string; counterpart_name: string | null; counterpart_email: string | null; subject: string | null; body: string | null; occurred_at: string; origin: string;
    }[],
  };
}
