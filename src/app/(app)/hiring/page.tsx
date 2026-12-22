import type { Metadata } from "next";
import Link from "next/link";
import { Megaphone, Plus } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { PostStatusBadge } from "@/components/hiring/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireOnboardedUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { POST_CATEGORIES, paymentsConfigured, postPrice } from "@/lib/hiring";
import { createClient } from "@/lib/supabase/server";
import { visitorCurrency } from "@/server/location";

export const metadata: Metadata = { title: "Hiring" };

export default async function HiringPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const { data: posts } = await supabase
    .from("job_posts")
    .select("id, title, category, company_name, status, live_until, created_at, hosted_applications(count)")
    .eq("employer_id", user.id)
    .order("created_at", { ascending: false });
  const price = postPrice(await visitorCurrency(user.id));

  return (
    <>
      <PageHeader
        title="Hiring"
        description={
          paymentsConfigured()
            ? `Post a job or freelance project. People apply right here in Worksphere. Every post is checked by our team, then costs ${price.label} for ${price.days} days.`
            : `Post a job or freelance project. People apply right here in Worksphere. Every post is checked by our team, then goes live for ${price.days} days. Posting is free for now.`
        }
        actions={
          <Link href="/hiring/new" className={buttonVariants({ size: "sm" })}>
            <Plus aria-hidden /> New post
          </Link>
        }
      />
      {posts?.length ? (
        <ul className="space-y-3">
          {posts.map((p) => {
            const count = Number((p.hosted_applications as unknown as { count: number }[] | null)?.[0]?.count ?? 0);
            return (
              <li key={p.id}>
                <Link href={`/hiring/${p.id}`} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-brand-600">
                  <Card className="transition-colors hover:border-brand-500">
                    <CardContent className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-ink">{p.title}</p>
                        <p className="text-sm text-ink-soft">
                          {POST_CATEGORIES[p.category as keyof typeof POST_CATEGORIES] ?? p.category} · {p.company_name}
                          {p.status === "live" && p.live_until ? ` · live until ${formatDate(p.live_until)}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm text-ink-soft">{count} {count === 1 ? "applicant" : "applicants"}</span>
                        <PostStatusBadge status={p.status} />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={Megaphone}
          title="No posts yet"
          description="Write your first post. You can save it as a draft and send it for review when it's ready."
          action={
            <Link href="/hiring/new" className={buttonVariants({ size: "sm" })}>
              <Plus aria-hidden /> New post
            </Link>
          }
        />
      )}
    </>
  );
}
