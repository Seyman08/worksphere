"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { userHasFeature } from "@/lib/entitlements";
import { botUsername, telegramConfigured } from "./send";
import { morningPackFor } from "@/server/apply-pack-ping";
import { allow, TOO_FAST } from "@/server/rate-limit";

type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; message: string };

async function userId() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, id: (data?.claims?.sub as string | undefined) ?? null };
}

/** A one-time link that opens our bot; pressing Start links this account (valid 30 minutes). */
export async function startTelegramLink(): Promise<Result<{ url: string }>> {
  if (!telegramConfigured()) return { ok: false, message: "Telegram alerts aren't switched on for this site yet." };
  const { id } = await userId();
  if (!id) return { ok: false, message: "Your session has ended. Sign in again." };
  const admin = createAdminClient();
  if (!(await userHasFeature(admin, id, "telegram"))) return { ok: false, message: "Telegram alerts come with Pro and Premium." };
  const token = randomBytes(18).toString("base64url");
  await admin.from("telegram_link_tokens").delete().eq("user_id", id);
  const { error } = await admin.from("telegram_link_tokens").insert({ token, user_id: id });
  if (error) return { ok: false, message: "We couldn't start that. Try again." };
  return { ok: true, data: { url: `https://t.me/${botUsername()}?start=${token}` } };
}

export async function setTelegramEnabled(enabled: boolean): Promise<Result> {
  const { supabase, id } = await userId();
  if (!id) return { ok: false, message: "Your session has ended. Sign in again." };
  const { error } = await supabase.from("telegram_links").update({ enabled }).eq("user_id", id);
  revalidatePath("/settings");
  return error ? { ok: false, message: "We couldn't change that. Try again." } : { ok: true, message: enabled ? "Telegram alerts are on." : "Telegram alerts are paused." };
}

export async function unlinkTelegram(): Promise<Result> {
  const { supabase, id } = await userId();
  if (!id) return { ok: false, message: "Your session has ended. Sign in again." };
  await supabase.from("telegram_links").delete().eq("user_id", id);
  revalidatePath("/settings");
  return { ok: true, message: "Telegram disconnected." };
}

/** Switches the morning "Your Apply Pack is ready" message on or off. */
export async function setMorningPack(on: boolean): Promise<Result> {
  const { supabase, id } = await userId();
  if (!id) return { ok: false, message: "Your session has ended. Sign in again." };
  const { error } = await supabase.from("telegram_links").update({ morning_pack: on }).eq("user_id", id);
  revalidatePath("/settings");
  return error ? { ok: false, message: "We couldn't change that. Try again." } : { ok: true, message: on ? "Morning message is on." : "Morning message is off." };
}

/** Sends this morning's message now, as a test. Doesn't use up tomorrow's message. */
export async function sendTestMorningPack(): Promise<Result> {
  if (!telegramConfigured()) return { ok: false, message: "Telegram alerts aren't switched on for this site yet." };
  const { id } = await userId();
  if (!id) return { ok: false, message: "Your session has ended. Sign in again." };
  if (!(await allow("share", `telegram-test:${id}`))) return { ok: false, message: TOO_FAST };
  const admin = createAdminClient();
  const { data: link } = await admin.from("telegram_links").select("user_id, last_pack_ids, last_pack_at, last_nudge_at, enabled").eq("user_id", id).maybeSingle();
  if (!link) return { ok: false, message: "Connect Telegram first." };
  if (!link.enabled) return { ok: false, message: "Your Telegram alerts are paused. Turn them on, then try again." };
  try {
    const outcome = await morningPackFor(admin, link, { test: true });
    if (outcome === "sent") return { ok: true, message: "Sent. Check Telegram: it has today's matches." };
    if (outcome === "nudged") return { ok: true, message: "Sent. No job ticked every box today, so Telegram has a note on how to get more matches." };
    if (outcome === "no_plan") return { ok: false, message: "Telegram alerts come with Pro and Premium." };
    return { ok: false, message: "Telegram didn't accept the message. Open the bot, press Start, then try again." };
  } catch {
    return { ok: false, message: "We couldn't send the test. Try again in a minute." };
  }
}
