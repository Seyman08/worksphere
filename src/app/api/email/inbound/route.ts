import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { parseInbound } from "@/lib/inbound-email";
import { createAdminClient } from "@/lib/supabase/server";
import { ingestEmail } from "@/server/email/ingest";
import { pushPending } from "@/server/push/send";
import { htmlToText } from "@/server/ingestion/normalise";

export const dynamic = "force-dynamic";

/** Accepts "Authorization: Basic <anything:secret>" (Postmark) or "Bearer <secret>". */
function authorised(request: NextRequest): boolean {
  const secret = process.env.INBOUND_EMAIL_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  let given = "";
  if (header.startsWith("Bearer ")) given = header.slice(7);
  else if (header.startsWith("Basic ")) given = Buffer.from(header.slice(6), "base64").toString("utf8").split(":").slice(1).join(":");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Webhook for emails users forward to their private address. */
export async function POST(request: NextRequest) {
  if (!process.env.INBOUND_EMAIL_SECRET) return NextResponse.json({ error: "Inbound email not configured" }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > 4_000_000) return NextResponse.json({ error: "Too large" }, { status: 413 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const configured = process.env.INBOUND_EMAIL_DOMAIN?.trim() || null;
  const parsed = parseInbound(body, configured?.includes("@") ? configured.split("@")[1]! : configured);
  // Unknown recipients are accepted and dropped, so senders can't probe for valid addresses.
  if (!parsed.token) return NextResponse.json({ ok: true, stored: false });

  const admin = createAdminClient();
  const { data: owner } = await admin.from("inbound_addresses").select("user_id").eq("token", parsed.token).maybeSingle();
  if (!owner) return NextResponse.json({ ok: true, stored: false });

  try {
    const result = await ingestEmail(
      admin,
      owner.user_id as string,
      {
        fromEmail: parsed.fromEmail,
        fromName: parsed.fromName,
        subject: parsed.subject,
        text: parsed.text?.trim() || htmlToText(parsed.html) || "",
        date: parsed.date && !Number.isNaN(Date.parse(parsed.date)) ? new Date(parsed.date).toISOString() : null,
        externalId: parsed.messageId,
      },
      { origin: "forwarded", keepAll: true },
    );
    if (result === "stored" || result === "gmail_confirmation") await pushPending(admin, owner.user_id as string).catch(() => null);
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    console.error("[email/inbound]", error);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
