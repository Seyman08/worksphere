import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand";
import { SetupRequired } from "@/components/setup-required";
import { requireUser } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Set up your workspace" };

// Always check the signed-in user per request; never serve a cached shell.
export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  if (!isSupabaseConfigured()) return <SetupRequired />;
  const user = await requireUser();
  if (user.onboardingCompleted) redirect("/overview");

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("candidate_profiles")
    .select("headline, country, city, preferred_titles, preferred_arrangements")
    .eq("user_id", user.id)
    .maybeSingle();

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <Logo />
      <div className="mt-8 rounded-2xl border border-line bg-surface p-6 sm:p-8">
        <h1 className="text-xl font-semibold">Let&apos;s set up your workspace</h1>
        <p className="mt-1 text-sm text-ink-soft">
          A few basics so we can show relevant work. You can change all of this later, and you&apos;ll still see every type
          of opportunity.
        </p>
        <OnboardingForm
          defaults={{
            fullName: user.fullName ?? "",
            primaryMode: user.primaryMode ?? undefined,
            headline: profile?.headline ?? "",
            preferredTitles: (profile?.preferred_titles ?? []).join(", "),
            country: profile?.country ?? "",
            city: profile?.city ?? "",
            arrangements: (profile?.preferred_arrangements ?? []).filter((a: string) => a !== "unspecified"),
          }}
        />
      </div>
    </main>
  );
}
