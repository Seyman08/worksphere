import type { Metadata } from "next";
import { Coach } from "@/components/coach/coach";
import { requireOnboardedUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Interview coach" };
export const maxDuration = 60;

/** Practise an interview for a job you're tracking: questions, your answers, honest feedback. */
export default async function InterviewCoachPage({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const user = await requireOnboardedUser();
  const { app } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase
    .from("applications")
    .select("id, title, organisation_name, status, updated_at")
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .not("status", "in", "(rejected,withdrawn,no_response,declined,awarded)")
    .order("updated_at", { ascending: false })
    .limit(50);
  const jobs = (data ?? []).map((r) => ({ id: r.id as string, title: r.title as string, company: (r.organisation_name as string) || null }));

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-black sm:text-3xl">Interview coach</h1>
      <p className="mt-1 max-w-2xl text-sm text-ink-soft">
        A mock interview before the real one. An AI interviewer asks the questions this employer is likely to ask, listens to your answers,
        and follows up the way a real interviewer would. Answer out loud or by typing. At the end you get a scorecard and a stronger version of
        each answer, built only from your own experience.
      </p>
      <div className="mt-6">
        <Coach jobs={jobs} initial={app ?? null} />
      </div>
    </div>
  );
}
