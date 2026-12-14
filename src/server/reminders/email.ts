/**
 * Reminder emails. Optional: needs RESEND_API_KEY and EMAIL_FROM. Without them
 * reminders still appear in the app; emails are simply skipped.
 */

export type DigestItem = { title: string; notes: string | null; due_at: string; link_path: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

export function buildDigest(name: string | null, items: DigestItem[], siteUrl: string) {
  const base = siteUrl.replace(/\/$/, "");
  const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
  const subject = items.length === 1 ? `Reminder: ${items[0]!.title}` : `You have ${items.length} reminders`;
  const text = [
    `Hi${name ? ` ${name}` : ""},`,
    "",
    ...items.flatMap((i) => [`- ${i.title} (${when(i.due_at)})`, ...(i.notes ? [`  ${i.notes}`] : []), `  ${base}${i.link_path}`]),
    "",
    `Manage reminders: ${base}/reminders`,
    `Change email settings: ${base}/settings`,
  ].join("\n");
  const html = `<p>Hi${name ? ` ${esc(name)}` : ""},</p><ul>${items
    .map((i) => `<li><a href="${esc(base + i.link_path)}">${esc(i.title)}</a><br><small>${esc(when(i.due_at))}</small>${i.notes ? `<br>${esc(i.notes)}` : ""}</li>`)
    .join("")}</ul><p><a href="${esc(base)}/reminders">Manage reminders</a> · <a href="${esc(base)}/settings">Email settings</a></p>`;
  return { subject, text, html };
}

export async function sendEmail(to: string, message: { subject: string; text: string; html: string }): Promise<boolean> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject: message.subject, text: message.text, html: message.html }),
    signal: AbortSignal.timeout(20_000),
  }).catch((e: Error) => {
    console.error("[email] network", e.message);
    return null;
  });
  if (!res?.ok) {
    if (res) console.error("[email] send failed", res.status, (await res.text().catch(() => "")).slice(0, 300));
    return false;
  }
  return true;
}
