import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Tables holding the user's own data. RLS limits every query to their rows.
const USER_TABLES = [
  "candidate_profiles", "profile_variants", "profile_skills", "work_experiences", "educations",
  "certifications", "portfolio_items", "opportunity_collections", "saved_opportunities", "applications",
  "application_events", "application_documents", "documents", "document_versions", "communication_records",
  "email_events", "reminders", "notifications", "notification_preferences", "ai_generations", "user_activity",
  "subscriptions",
] as const;

export const dynamic = "force-dynamic";

/** GDPR-style data export: everything the user owns, as one JSON file. */
export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const userId = auth.user.id;

  const result: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    note: "Stored files (CVs, documents) are listed in document_versions; download them from the Documents page.",
  };

  const { data: account } = await supabase.from("users").select("*").eq("id", userId).maybeSingle();
  result.account = account;

  const { data: integrations } = await supabase
    .from("email_integrations")
    .select("id, provider, email_address, status, scopes, connected_at, revoked_at")
    .eq("user_id", userId);
  result.email_integrations = integrations ?? [];

  const { data: submitted } = await supabase.from("opportunities").select("*").eq("submitted_by", userId);
  result.submitted_opportunities = submitted ?? [];

  const { data: reports } = await supabase.from("opportunity_reports").select("*").eq("user_id", userId);
  result.opportunity_reports = reports ?? [];

  for (const table of USER_TABLES) {
    const { data, error } = await supabase.from(table).select("*").eq("user_id", userId);
    if (error) return NextResponse.json({ error: `Export failed while reading ${table}. Please try again.` }, { status: 500 });
    result[table] = data;
  }

  await supabase.from("user_activity").insert({ user_id: userId, action: "account.exported" });

  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(result, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="my-data-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
