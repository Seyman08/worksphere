import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { withJobLog } from "@/server/jobs";
import { runReminders } from "@/server/reminders/run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Delivers due reminders and sends reminder emails. Requires CRON_SECRET. */
export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await withJobLog("reminders", () => runReminders())) });
  } catch (error) {
    console.error("[cron/reminders]", error);
    return NextResponse.json({ ok: false, error: "Reminder run failed" }, { status: 500 });
  }
}
