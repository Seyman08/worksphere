import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Sparkles } from "lucide-react";
import { DraftReview, type Generation } from "@/components/ai/draft-review";
import { KIND_LABELS } from "@/lib/ai-labels";
import { PageHeader } from "@/components/app/page-header";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getEntitlements } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";
import { loadGenerations, loadProfileSkillNames } from "@/server/ai/queries";
import { isAiConfigured } from "@/server/ai/provider";

export const metadata: Metadata = { title: "AI drafts" };

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const user = await requireOnboardedUser();
  const { kind } = await searchParams;
  const supabase = await createClient();
  const [all, skills, entitlements, { data: used }, { data: apps }] = await Promise.all([
    loadGenerations(user.id, { limit: 60 }),
    loadProfileSkillNames(user.id),
    getEntitlements(supabase, user.id),
    supabase.rpc("my_ai_usage_this_month"),
    supabase.from("applications").select("id, title, organisation_name, kind").eq("user_id", user.id),
  ]);
  const appById = new Map((apps ?? []).map((a) => [a.id as string, a]));
  const filter = kind && kind in KIND_LABELS ? (kind as Generation["kind"]) : null;
  const shown = filter ? all.filter((g) => g.kind === filter) : all;
  const monthly = entitlements.limits.ai_generations_monthly ?? 0;

  return (
    <>
      <Link href="/documents" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Documents
      </Link>
      <PageHeader
        title="AI drafts"
        description={`Everything the AI has written for you. Drafts are only used once you approve them. ${isAiConfigured() ? `${Number(used ?? 0)} of ${monthly} generations used this month.` : "AI isn't switched on for this site yet."}`}
      />
      <nav aria-label="Filter drafts" className="mb-4 flex flex-wrap gap-3 text-sm">
        <Link href="/assistant" className={!filter ? "font-medium text-brand-700" : "text-ink-soft hover:text-ink"}>
          All
        </Link>
        {Object.entries(KIND_LABELS).map(([k, l]) => (
          <Link key={k} href={`/assistant?kind=${k}`} className={filter === k ? "font-medium text-brand-700" : "text-ink-soft hover:text-ink"}>
            {l}
          </Link>
        ))}
      </nav>
      {shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center">
          <Sparkles className="mx-auto size-8 text-brand-600" aria-hidden />
          <p className="mt-3 font-medium">No AI drafts yet</p>
          <p className="mt-1 text-sm text-ink-soft">Open an application or freelance project and use the AI assistant, or analyse a CV from your documents.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {shown.map((g) => {
            const app = g.application_id ? appById.get(g.application_id) : null;
            return (
              <section key={g.id} className="space-y-2">
                {app ? (
                  <Link href={`/${app.kind === "freelance" ? "freelance" : "applications"}/${app.id}`} className="text-sm text-brand-700 hover:underline">
                    For {[app.title, app.organisation_name].filter(Boolean).join(" at ")}
                  </Link>
                ) : null}
                <DraftReview gen={g} profileSkills={skills} />
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
