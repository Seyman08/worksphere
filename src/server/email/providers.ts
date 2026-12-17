import "server-only";
import { publicEnv } from "@/lib/env";
import { htmlToText } from "@/server/ingestion/normalise";
import type { IncomingEmail } from "./ingest";

export type Provider = "gmail" | "outlook";
export type Tokens = { access_token: string; refresh_token: string | null; expires_at: number };

export class ReauthRequired extends Error {}

const CONFIG = {
  gmail: {
    id: "GOOGLE_OAUTH_CLIENT_ID",
    secret: "GOOGLE_OAUTH_CLIENT_SECRET",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "openid email https://www.googleapis.com/auth/gmail.readonly",
    extra: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" },
  },
  outlook: {
    id: "MICROSOFT_OAUTH_CLIENT_ID",
    secret: "MICROSOFT_OAUTH_CLIENT_SECRET",
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scope: "offline_access openid email User.Read Mail.Read",
    extra: { prompt: "select_account" },
  },
} as const;

export function providerConfigured(p: Provider): boolean {
  return Boolean(process.env[CONFIG[p].id]?.trim() && process.env[CONFIG[p].secret]?.trim() && process.env.TOKEN_ENCRYPTION_KEY?.trim());
}

const redirectUri = (p: Provider) => `${publicEnv.siteUrl.replace(/\/$/, "")}/api/integrations/${p}/callback`;

export function authorizeUrl(p: Provider, state: string): string {
  const c = CONFIG[p];
  const params = new URLSearchParams({ client_id: process.env[c.id]!, redirect_uri: redirectUri(p), response_type: "code", scope: c.scope, state, ...c.extra });
  return `${c.authorize}?${params}`;
}

async function tokenRequest(p: Provider, params: Record<string, string>): Promise<Tokens> {
  const c = CONFIG[p];
  const res = await fetch(c.token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env[c.id]!, client_secret: process.env[c.secret]!, ...params }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (data.error === "invalid_grant") throw new ReauthRequired("Access was revoked or expired");
    throw new Error(`${p} token error: ${String(data.error_description ?? data.error ?? res.status)}`);
  }
  return {
    access_token: String(data.access_token),
    refresh_token: (data.refresh_token as string | undefined) ?? params.refresh_token ?? null,
    expires_at: Date.now() + Number(data.expires_in ?? 3600) * 1000,
  };
}

export const exchangeCode = (p: Provider, code: string) => tokenRequest(p, { grant_type: "authorization_code", code, redirect_uri: redirectUri(p) });

export async function freshTokens(p: Provider, t: Tokens): Promise<{ tokens: Tokens; refreshed: boolean }> {
  if (t.expires_at - Date.now() > 120_000) return { tokens: t, refreshed: false };
  if (!t.refresh_token) throw new ReauthRequired("No refresh token");
  return { tokens: await tokenRequest(p, { grant_type: "refresh_token", refresh_token: t.refresh_token }), refreshed: true };
}

async function api<T>(url: string, token: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}`, ...headers }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 401) throw new ReauthRequired("Unauthorised");
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return (await res.json()) as T;
}

export async function accountEmail(p: Provider, token: string): Promise<string> {
  if (p === "gmail") return (await api<{ emailAddress: string }>("https://gmail.googleapis.com/gmail/v1/users/me/profile", token)).emailAddress.toLowerCase();
  const me = await api<{ mail: string | null; userPrincipalName: string }>("https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName", token);
  return (me.mail ?? me.userPrincipalName).toLowerCase();
}

export async function revoke(p: Provider, t: Tokens): Promise<void> {
  if (p !== "gmail") return; // Microsoft has no token revocation endpoint; users can remove the app in their account.
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t.refresh_token ?? t.access_token)}`, { method: "POST" }).catch(() => undefined);
}

// --- Reading messages ------------------------------------------------------

type GmailPart = { mimeType?: string; body?: { data?: string }; parts?: GmailPart[]; headers?: { name: string; value: string }[] };
const b64url = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");

function gmailBody(part: GmailPart): { text: string | null; html: string | null } {
  if (part.mimeType === "text/plain" && part.body?.data) return { text: b64url(part.body.data), html: null };
  if (part.mimeType === "text/html" && part.body?.data) return { text: null, html: b64url(part.body.data) };
  let text: string | null = null;
  let html: string | null = null;
  for (const p of part.parts ?? []) {
    const r = gmailBody(p);
    text ??= r.text;
    html ??= r.html;
  }
  return { text, html };
}

function parseFrom(value: string): { email: string; name: string | null } {
  const email = value.match(/<([^>]+)>/)?.[1] ?? value.trim();
  const name = value.replace(/<[^>]*>/, "").replace(/"/g, "").trim();
  return { email: email.toLowerCase(), name: name && name !== email ? name : null };
}

/** Recent inbox messages since `since` (at most `limit`). */
export async function recentMessages(p: Provider, token: string, since: Date, opts: { limit?: number; gmailTerms?: string | null } = {}): Promise<IncomingEmail[]> {
  const limit = opts.limit ?? 40;
  if (p === "gmail") {
    // Gmail only returns emails naming something the user tracks AND using job words.
    const jobWords = "(application OR applied OR applying OR interview OR candidate OR position OR role OR vacancy OR recruiter OR recruitment OR offer OR shortlisted OR proposal)";
    const q = `after:${Math.floor(since.getTime() / 1000)} -category:promotions -category:social -category:forums ${opts.gmailTerms ?? ""} ${jobWords}`.replace(/\s+/g, " ").trim();
    const list = await api<{ messages?: { id: string }[] }>(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${limit}&q=${encodeURIComponent(q)}`, token);
    const out: IncomingEmail[] = [];
    for (const { id } of list.messages ?? []) {
      const m = await api<{ id: string; internalDate: string; payload: GmailPart }>(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, token);
      const h = (n: string) => m.payload.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? "";
      const from = parseFrom(h("from"));
      const body = gmailBody(m.payload);
      out.push({
        fromEmail: from.email,
        fromName: from.name,
        subject: h("subject"),
        text: (body.text ?? htmlToText(body.html) ?? "").trim(),
        date: new Date(Number(m.internalDate)).toISOString(),
        externalId: h("message-id") || m.id,
      });
    }
    return out;
  }
  const url =
    `https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=${limit}&$orderby=receivedDateTime desc` +
    `&$filter=${encodeURIComponent(`receivedDateTime ge ${since.toISOString()}`)}&$select=id,subject,from,receivedDateTime,body,internetMessageId`;
  const data = await api<{ value: { id: string; subject: string | null; from?: { emailAddress?: { address?: string; name?: string } }; receivedDateTime: string; body?: { content?: string }; internetMessageId?: string }[] }>(
    url,
    token,
    { prefer: 'outlook.body-content-type="text"' },
  );
  return data.value.map((m) => ({
    fromEmail: (m.from?.emailAddress?.address ?? "").toLowerCase(),
    fromName: m.from?.emailAddress?.name ?? null,
    subject: m.subject ?? "",
    text: (m.body?.content ?? "").trim(),
    date: m.receivedDateTime,
    externalId: m.internetMessageId ?? m.id,
  }));
}
