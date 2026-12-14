/** Normalises inbound-email webhook payloads (Postmark, or a simple generic shape). */

export type ParsedInbound = {
  token: string | null;
  fromEmail: string;
  fromName: string | null;
  subject: string;
  text: string | null;
  html: string | null;
  messageId: string | null;
  date: string | null;
};

const TOKEN = /^[a-z0-9]{12,40}$/;

/** Finds the user's token in "token@domain", "anything+token@domain" or Postmark's MailboxHash. */
export function tokenFromAddress(address: string | null | undefined, domain: string | null): string | null {
  if (!address) return null;
  const email = (address.match(/<([^>]+)>/)?.[1] ?? address).trim().toLowerCase();
  const [local, host] = email.split("@");
  if (!local || !host) return null;
  if (domain && host !== domain.toLowerCase()) {
    const plus = local.split("+")[1];
    return plus && TOKEN.test(plus) ? plus : null;
  }
  const candidate = local.includes("+") ? local.split("+")[1]! : local;
  return TOKEN.test(candidate) ? candidate : null;
}

export function parseInbound(body: Record<string, unknown>, domain: string | null): ParsedInbound {
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  // Postmark inbound
  if ("FromFull" in body || "MailboxHash" in body || "TextBody" in body) {
    const headers = Array.isArray(body.Headers) ? (body.Headers as { Name: string; Value: string }[]) : [];
    const header = (n: string) => headers.find((h) => h.Name?.toLowerCase() === n)?.Value ?? null;
    const recipients = [str(body.OriginalRecipient), ...((body.ToFull as { Email?: string }[] | undefined) ?? []).map((t) => t.Email ?? null), str(body.To)];
    const hash = str(body.MailboxHash)?.toLowerCase() ?? null;
    const from = body.FromFull as { Email?: string; Name?: string } | undefined;
    return {
      token: hash && TOKEN.test(hash) ? hash : (recipients.map((r) => tokenFromAddress(r, domain)).find(Boolean) ?? null),
      fromEmail: (from?.Email ?? str(body.From) ?? "").toLowerCase(),
      fromName: from?.Name || str(body.FromName) || null,
      subject: str(body.Subject) ?? "",
      text: str(body.TextBody),
      html: str(body.HtmlBody),
      messageId: header("message-id") ?? str(body.MessageID),
      date: str(body.Date),
    };
  }
  // Generic: { to, from, from_name, subject, text, html, message_id, date }
  const to = Array.isArray(body.to) ? (body.to as string[]) : [str(body.to)];
  return {
    token: to.map((r) => tokenFromAddress(r, domain)).find(Boolean) ?? null,
    fromEmail: (str(body.from)?.match(/<([^>]+)>/)?.[1] ?? str(body.from) ?? "").trim().toLowerCase(),
    fromName: str(body.from_name),
    subject: str(body.subject) ?? "",
    text: str(body.text),
    html: str(body.html),
    messageId: str(body.message_id),
    date: str(body.date),
  };
}
