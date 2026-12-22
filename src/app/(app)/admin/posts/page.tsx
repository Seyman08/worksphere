import type { Metadata } from "next";
import { ReviewControls } from "@/components/hiring/post-actions";
import { PostStatusBadge } from "@/components/hiring/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate, formatPay } from "@/lib/format";
import { POST_CATEGORIES } from "@/lib/hiring";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/server/admin/guard";

export const metadata: Metadata = { title: "Admin: job posts" };

export default async function AdminPostsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireAdmin();
  const { show } = await searchParams;
  const supabase = await createClient();
  let q = supabase
    .from("job_posts")
    .select("id, title, category, company_name, company_website, description, status, submitted_at, review_note, pay_min, pay_max, pay_currency, pay_period, location_text, employer:users!job_posts_employer_id_fkey(email, full_name), job_post_questions(prompt)")
    .order("submitted_at", { ascending: true, nullsFirst: false })
    .limit(100);
  q = show === "all" ? q.neq("status", "draft") : q.in("status", ["pending_review", "approved"]);
  const { data: posts } = await q;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-semibold">Job posts</h1>
        <a href={show === "all" ? "/admin/posts" : "/admin/posts?show=all"} className="text-sm text-brand-700 hover:underline">
          {show === "all" ? "Show only ones to review" : "Show all posts"}
        </a>
      </div>
      <p className="text-sm text-ink-soft">
        Check each post is a real job or project: no upfront fees, no requests for bank details, a believable employer, and clear pay or duties. Approve it and the employer is asked to pay. Send it back with a note if something needs fixing.
      </p>
      {posts?.length ? (
        posts.map((p) => {
          const emp = (Array.isArray(p.employer) ? p.employer[0] : p.employer) as { email: string; full_name: string | null } | null;
          const pay = formatPay(p.pay_min === null ? null : Number(p.pay_min), p.pay_max === null ? null : Number(p.pay_max), p.pay_currency, p.pay_period);
          return (
            <Card key={p.id}>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle>{p.title}</CardTitle>
                  <p className="text-sm text-ink-soft">
                    {POST_CATEGORIES[p.category as keyof typeof POST_CATEGORIES]} · {p.company_name}
                    {p.company_website ? <> · <a href={p.company_website} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">{p.company_website}</a></> : null}
                  </p>
                  <p className="text-xs text-ink-faint">Posted by {emp?.full_name ?? "?"} ({emp?.email}) · sent {formatDate(p.submitted_at)}</p>
                </div>
                <PostStatusBadge status={p.status} />
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p>{[pay, p.location_text].filter(Boolean).join(" · ") || "No pay or location given"}</p>
                <details>
                  <summary className="cursor-pointer text-brand-700">Read the description</summary>
                  <p className="mt-2 whitespace-pre-wrap">{p.description}</p>
                  {(p.job_post_questions as { prompt: string }[] | null)?.length ? (
                    <ul className="mt-2 list-disc pl-5 text-ink-soft">
                      {(p.job_post_questions as { prompt: string }[]).map((x, i) => <li key={i}>{x.prompt}</li>)}
                    </ul>
                  ) : null}
                </details>
                {p.review_note ? <p className="text-ink-soft">Last note: {p.review_note}</p> : null}
                <ReviewControls postId={p.id} status={p.status} />
              </CardContent>
            </Card>
          );
        })
      ) : (
        <p className="text-sm text-ink-soft">Nothing to review right now.</p>
      )}
    </div>
  );
}
