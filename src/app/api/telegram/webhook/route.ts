import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { sendTelegramMessage, telegramConfigured } from "@/server/telegram/send";

export const dynamic = "force-dynamic";

function fromTelegram(request: NextRequest): boolean {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("x-telegram-bot-api-secret-token") ?? "");
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

type Update = { message?: { text?: string; chat?: { id?: number; type?: string }; from?: { username?: string } } };

/** Messages to our bot: "/start <code>" links an account, "/stop" pauses, "/start" again resumes. */
export async function POST(request: NextRequest) {
  if (!telegramConfigured() || !fromTelegram(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const update = (await request.json().catch(() => ({}))) as Update;
  const msg = update.message;
  const chatId = msg?.chat?.id;
  if (!msg?.text || typeof chatId !== "number" || msg.chat?.type !== "private") return NextResponse.json({ ok: true });
  const admin = createAdminClient();
  const text = msg.text.trim();
  const site = publicEnv.siteUrl;

  const start = text.match(/^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{16,64}))?$/);
  if (start?.[1]) {
    const { data: tok } = await admin.from("telegram_link_tokens").select("user_id, expires_at").eq("token", start[1]).maybeSingle();
    await admin.from("telegram_link_tokens").delete().eq("token", start[1]);
    if (!tok || new Date(tok.expires_at as string).getTime() < Date.now()) {
      await sendTelegramMessage(chatId, "That link has expired. Open Worksphere → Settings → Telegram and press <b>Connect Telegram</b> again.");
      return NextResponse.json({ ok: true });
    }
    // One chat per account and one account per chat.
    await admin.from("telegram_links").delete().eq("chat_id", chatId);
    await admin.from("telegram_links").upsert({ user_id: tok.user_id, chat_id: chatId, username: msg.from?.username ?? null, enabled: true, linked_at: new Date().toISOString() });
    await sendTelegramMessage(chatId, "✅ <b>Connected to Worksphere.</b>\nYou'll get your job alerts, follow-up reminders and new jobs from companies you follow here.\n\nSend /stop to pause them.", { text: "Open Worksphere", url: `${site}/overview` });
    return NextResponse.json({ ok: true });
  }
  if (/^\/stop\b/.test(text)) {
    await admin.from("telegram_links").update({ enabled: false }).eq("chat_id", chatId);
    await sendTelegramMessage(chatId, "Paused. Send /start to turn alerts back on.");
    return NextResponse.json({ ok: true });
  }
  if (/^\/start\b/.test(text)) {
    const { data } = await admin.from("telegram_links").update({ enabled: true }).eq("chat_id", chatId).select("user_id");
    await sendTelegramMessage(
      chatId,
      data?.length ? "Alerts are back on. ✅" : "Hi! To get your Worksphere alerts here, open Worksphere → Settings → Telegram and press <b>Connect Telegram</b>.",
      { text: "Open Worksphere", url: `${site}/settings#telegram` },
    );
    return NextResponse.json({ ok: true });
  }
  await sendTelegramMessage(chatId, "I send your Worksphere alerts here. Send /stop to pause or /start to resume.");
  return NextResponse.json({ ok: true });
}
