/**
 * Follow-up nudges: a polite message to send when you've heard nothing back.
 * Written from the application's own details; no AI needed.
 */
export type FollowUpInput = {
  kind: "employment" | "freelance";
  status: string;
  title: string;
  organisation_name: string | null;
  contact_name: string | null;
  applied_at: string | null;
  proposal_submitted_at: string | null;
  your_name: string | null;
};

const DAY = 86_400_000;

/** When it was sent, if it's still waiting on a reply. */
export function waitingSince(a: Pick<FollowUpInput, "kind" | "status" | "applied_at" | "proposal_submitted_at">): string | null {
  if (a.kind === "employment" && a.status === "applied") return a.applied_at;
  if (a.kind === "freelance" && a.status === "proposal_submitted") return a.proposal_submitted_at;
  return null;
}

/** Nudge at 7 days, and once more at 14, while it's still waiting. */
export function needsNudge(a: Pick<FollowUpInput, "kind" | "status" | "applied_at" | "proposal_submitted_at"> & { followup_nudged_at: string | null }, now = Date.now()): boolean {
  const since = waitingSince(a);
  if (!since) return false;
  const age = (now - new Date(since).getTime()) / DAY;
  if (age < 7 || age > 30) return false;
  if (!a.followup_nudged_at) return true;
  const last = (now - new Date(a.followup_nudged_at).getTime()) / DAY;
  return age >= 14 && last >= 6.5 && new Date(a.followup_nudged_at).getTime() < new Date(since).getTime() + 14 * DAY;
}

export function followUpMessage(a: FollowUpInput, now = Date.now()): { subject: string; body: string } {
  const since = waitingSince(a) ?? a.applied_at ?? a.proposal_submitted_at;
  const days = since ? Math.max(1, Math.round((now - new Date(since).getTime()) / DAY)) : null;
  const when = days == null ? "recently" : days < 14 ? "last week" : `about ${Math.round(days / 7)} weeks ago`;
  const hi = a.contact_name?.trim() ? `Hi ${a.contact_name.trim().split(/\s+/)[0]},` : "Hello,";
  const org = a.organisation_name?.trim();
  const sign = a.your_name?.trim() ? `\n\nBest wishes,\n${a.your_name.trim()}` : "\n\nBest wishes";
  if (a.kind === "freelance") {
    return {
      subject: `Following up on my proposal: ${a.title}`,
      body: `${hi}\n\nI sent a proposal for "${a.title}" ${when} and wanted to check whether you've had a chance to look at it. I'm still very interested and happy to answer any questions, adjust the scope, or have a quick call if that helps.${sign}`,
    };
  }
  return {
    subject: `Following up on my application: ${a.title}`,
    body: `${hi}\n\nI applied for the ${a.title} role${org ? ` at ${org}` : ""} ${when} and wanted to follow up. I'm still very interested in the position and would be glad to share anything else that would help, or to talk whenever suits you.\n\nThank you for your time.${sign}`,
  };
}
