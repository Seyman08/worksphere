import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getEntitlements } from "@/lib/entitlements";
import { loadProfile } from "../load-profile";
import { VariantsManager, type Choices, type Variant } from "./variants-manager";

export const metadata: Metadata = { title: "Profile versions" };

const str = (v: unknown) => (typeof v === "string" ? v : "");

export default async function VariantsPage() {
  const user = await requireOnboardedUser();
  const data = await loadProfile(user.id);
  const entitlements = await getEntitlements(data.supabase, user.id);

  const choices: Choices = {
    experience: data.experiences.map((e) => ({
      id: e.id,
      label: `${str(e.job_title)}, ${str(e.organisation)}`,
      detail: str(e.start_date).slice(0, 4) + (e.is_current ? " – now" : e.end_date ? ` – ${str(e.end_date).slice(0, 4)}` : ""),
    })),
    skills: data.skills.map((s) => ({ id: s.id, label: s.name })),
    education: data.educations.map((e) => ({ id: e.id, label: `${str(e.qualification)}, ${str(e.institution)}` })),
    portfolio: data.portfolio.map((p) => ({ id: p.id, label: str(p.title) })),
  };

  return (
    <>
      <Link href="/profile" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to profile
      </Link>
      <PageHeader
        title="Profile versions"
        description="Tailored versions of your profile for different kinds of work. They reuse your profile, so updates flow through automatically."
      />
      <VariantsManager
        variants={data.variants as unknown as Variant[]}
        choices={choices}
        base={{ headline: str(data.profile?.headline), summary: str(data.profile?.summary) }}
        limit={entitlements.limits.profile_variants ?? 0}
        planCode={entitlements.planCode}
      />
    </>
  );
}
