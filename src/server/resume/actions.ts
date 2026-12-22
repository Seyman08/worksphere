"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { kindForCategory } from "@/lib/pipeline";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true; message: string; link?: string } | { ok: false; message: string };

/** Answers "Did you finish applying?" for a job you went off to apply for. */
export async function answerApplied(opportunityId: string, answer: "applied" | "later" | "no"): Promise<Result> {
  if (!z.string().uuid().safeParse(opportunityId).success || !["applied", "later", "no"].includes(answer)) return { ok: false, message: "That job no longer exists." };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) return { ok: false, message: "Sign in again." };
  await supabase.from("outbound_applies").update({ answer, answered_at: new Date().toISOString() }).eq("user_id", userId).eq("opportunity_id", opportunityId);
  revalidatePath("/overview");
  if (answer !== "applied") return { ok: true, message: answer === "later" ? "We'll ask again tomorrow." : "Okay, we won't ask about this one again." };

  // Mark it applied: update the tracked application, or start one.
  const { data: opp } = await supabase.from("opportunities").select("title, organisation_name, category, apply_url, original_url").eq("id", opportunityId).maybeSingle();
  if (!opp) return { ok: false, message: "That job no longer exists." };
  const kind = kindForCategory(opp.category as string);
  const sent = kind === "freelance" ? "proposal_submitted" : "applied";
  const now = new Date().toISOString();
  const dateCol = kind === "freelance" ? "proposal_submitted_at" : "applied_at";
  const { data: existing } = await supabase.from("applications").select("id, status, applied_at, proposal_submitted_at").eq("user_id", userId).eq("opportunity_id", opportunityId).is("deleted_at", null).maybeSingle();
  const base = kind === "freelance" ? "/freelance" : "/applications";
  if (existing) {
    const early = ["saved", "preparing", "evaluating", "proposal_drafting"].includes(existing.status as string);
    if (early) await supabase.from("applications").update({ status: sent, ...(existing[dateCol] ? {} : { [dateCol]: now }) }).eq("id", existing.id);
    revalidatePath(base);
    return { ok: true, message: "Marked as applied. We'll remind you to follow up if you don't hear back.", link: `${base}/${existing.id}` };
  }
  const { data, error } = await supabase
    .from("applications")
    .insert({
      user_id: userId,
      kind,
      opportunity_id: opportunityId,
      title: opp.title,
      organisation_name: opp.organisation_name,
      application_url: opp.apply_url ?? opp.original_url,
      status: sent,
      [dateCol]: now,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: "We couldn't save that. Try again." };
  await supabase.from("user_activity").insert({ user_id: userId, action: `${kind}.created`, entity_type: "application", entity_id: data.id });
  revalidatePath(base);
  return { ok: true, message: "Added to your tracker as applied. We'll remind you to follow up if you don't hear back.", link: `${base}/${data.id}` };
}
