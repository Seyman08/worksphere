"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true; message: string } | { ok: false; error: string };

/** Adds a job title to the roles they're aiming for (at most 10). */
export async function addTargetRole(title: string): Promise<Result> {
  const parsed = z.string().trim().min(2).max(100).safeParse(title);
  if (!parsed.success) return { ok: false, error: "That role name doesn't look right." };
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("candidate_profiles").select("preferred_titles").eq("user_id", user.id).maybeSingle();
  const current = ((data?.preferred_titles as string[] | null) ?? []).filter(Boolean);
  if (current.some((t) => t.toLowerCase() === parsed.data.toLowerCase())) return { ok: true, message: "That's already one of your target roles." };
  if (current.length >= 10) return { ok: false, error: "You have 10 target roles already. Remove one in your profile first." };
  const { error } = await supabase
    .from("candidate_profiles")
    .upsert({ user_id: user.id, preferred_titles: [...current, parsed.data] }, { onConflict: "user_id" });
  if (error) return { ok: false, error: "Couldn't save that role. Try again." };
  revalidatePath("/profile", "layout");
  revalidatePath("/discover", "layout");
  revalidatePath("/overview");
  return { ok: true, message: `Added "${parsed.data}" to your target roles.` };
}
