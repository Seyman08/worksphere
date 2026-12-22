"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const keySchema = z.string().regex(/^[a-z0-9:_-]{1,120}$/i);
const saveSchema = z.object({
  key: keySchema,
  path: z.string().regex(/^\/[A-Za-z0-9/_?=&%.-]*$/).max(300),
  title: z.string().min(1).max(200),
  data: z.unknown(),
});

async function who() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null };
}

/** Saves what someone has typed so far (called a moment after they stop typing). */
export async function saveDraft(input: unknown): Promise<{ ok: boolean }> {
  const p = saveSchema.safeParse(input);
  if (!p.success) return { ok: false };
  const json = JSON.stringify(p.data.data ?? null);
  if (json.length > 150_000) return { ok: false };
  const { supabase, userId } = await who();
  if (!userId) return { ok: false };
  const { error } = await supabase
    .from("drafts")
    .upsert({ user_id: userId, key: p.data.key, path: p.data.path, title: p.data.title, data: JSON.parse(json), updated_at: new Date().toISOString() });
  return { ok: !error };
}

export async function loadDraft(key: string): Promise<{ data: unknown; updatedAt: string } | null> {
  if (!keySchema.safeParse(key).success) return null;
  const { supabase, userId } = await who();
  if (!userId) return null;
  const { data } = await supabase.from("drafts").select("data, updated_at").eq("user_id", userId).eq("key", key).maybeSingle();
  return data ? { data: data.data, updatedAt: data.updated_at as string } : null;
}

export async function clearDraft(key: string): Promise<void> {
  if (!keySchema.safeParse(key).success) return;
  const { supabase, userId } = await who();
  if (!userId) return;
  await supabase.from("drafts").delete().eq("user_id", userId).eq("key", key);
}
