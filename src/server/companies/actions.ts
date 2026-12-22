"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true; message: string } | { ok: false; message: string };

/** Follow a company: you'll be told about its new jobs (in the app, and in Telegram if linked). */
export async function setFollow(companyName: string, follow: boolean): Promise<Result> {
  const name = companyName.trim().slice(0, 200);
  if (!name) return { ok: false, message: "We couldn't find that company." };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) return { ok: false, message: "Sign in to follow companies." };
  const { data: key } = await supabase.rpc("company_key", { p_name: name });
  if (!key) return { ok: false, message: "We couldn't find that company." };
  const { error } = follow
    ? await supabase.from("company_follows").upsert({ user_id: userId, company_key: key as string, company_name: name }, { onConflict: "user_id,company_key", ignoreDuplicates: true })
    : await supabase.from("company_follows").delete().eq("user_id", userId).eq("company_key", key as string);
  revalidatePath(`/companies/${encodeURIComponent(name)}`);
  revalidatePath("/companies");
  if (error) return { ok: false, message: "We couldn't change that. Try again." };
  return { ok: true, message: follow ? `Following ${name}. We'll tell you about its new jobs.` : `Stopped following ${name}.` };
}
