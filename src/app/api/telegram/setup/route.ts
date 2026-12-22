import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { publicEnv } from "@/lib/env";
import { telegramApi, telegramConfigured } from "@/server/telegram/send";

export const dynamic = "force-dynamic";

/** One-time setup, for admins: tells Telegram where to send messages for our bot. Open while signed in. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) return NextResponse.json({ error: "Admins only. Sign in as an admin and open this again." }, { status: 403 });
  if (!telegramConfigured()) return NextResponse.json({ error: "Add TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME and TELEGRAM_WEBHOOK_SECRET in Vercel first, then redeploy." }, { status: 503 });
  const url = `${publicEnv.siteUrl}/api/telegram/webhook`;
  const r = await telegramApi("setWebhook", { url, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET!.trim(), allowed_updates: ["message"], drop_pending_updates: true });
  await telegramApi("setMyCommands", { commands: [{ command: "start", description: "Turn alerts on" }, { command: "stop", description: "Pause alerts" }] });
  return NextResponse.json(r.ok ? { ok: true, webhook: url, message: "Telegram is set up. People can now connect it in Settings." } : { ok: false, error: r.description });
}
