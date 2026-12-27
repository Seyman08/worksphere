import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { userHasFeature } from "@/lib/entitlements";

/**
 * Telegram alerts through a bot you create with @BotFather. Needs
 * TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME and TELEGRAM_WEBHOOK_SECRET.
 */
export function telegramConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.TELEGRAM_BOT_TOKEN?.trim() && env.TELEGRAM_BOT_USERNAME?.trim() && env.TELEGRAM_WEBHOOK_SECRET?.trim());
}

export const botUsername = () => (process.env.TELEGRAM_BOT_USERNAME ?? "").trim().replace(/^@/, "");

/** Telegram's HTML mode: only these three characters need escaping. */
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function telegramApi(method: string, body: Record<string, unknown>): Promise<{ ok: boolean; description?: string; result?: unknown }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return { ok: false, description: "not configured" };
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  return (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as { ok: boolean; description?: string; result?: unknown };
}

export async function sendTelegramMessage(chatId: number, html: string, button?: { text: string; url: string }) {
  return telegramApi("sendMessage", {
    chat_id: chatId,
    text: html.slice(0, 4000),
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    ...(button ? { reply_markup: { inline_keyboard: [[{ text: button.text, url: button.url }]] } } : {}),
  });
}

/**
 * Sends a notification to someone's Telegram, if they've linked it. Never
 * throws: Telegram being down mustn't stop the in-app notification.
 * If they blocked the bot, the link is switched off.
 */
export async function notifyTelegram(admin: SupabaseClient, userId: string, n: { title: string; lines?: string[]; link?: string; linkText?: string }) {
  if (!telegramConfigured()) return false;
  try {
    const { data } = await admin.from("telegram_links").select("chat_id, enabled").eq("user_id", userId).maybeSingle();
    if (!data?.enabled) return false;
    // Telegram comes with Pro and Premium. The link is kept, so it works again on upgrade.
    if (!(await userHasFeature(admin, userId, "telegram"))) return false;
    const base = publicEnv.siteUrl;
    const text = [`<b>${esc(n.title)}</b>`, ...(n.lines ?? []).map(esc)].join("\n");
    const url = n.link ? (n.link.startsWith("http") ? n.link : `${base}${n.link}`) : undefined;
    const r = await sendTelegramMessage(Number(data.chat_id), text, url ? { text: n.linkText ?? "Open in Worksphere", url } : undefined);
    if (!r.ok && /blocked|chat not found|deactivated/i.test(r.description ?? "")) {
      await admin.from("telegram_links").update({ enabled: false }).eq("user_id", userId);
    }
    return r.ok;
  } catch (e) {
    console.error("[telegram]", e);
    return false;
  }
}
