import type { Metadata } from "next";
import { Gift, Sparkles, Users } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { publicEnv } from "@/lib/env";
import { requireOnboardedUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ShareInvite } from "./share-invite";

export const metadata: Metadata = { title: "Invite friends" };

export default async function InvitePage() {
  await requireOnboardedUser();
  const supabase = await createClient();
  const [{ data: code }, { data: stats }] = await Promise.all([supabase.rpc("my_referral_code"), supabase.rpc("my_referral_stats")]);
  const s = (Array.isArray(stats) ? stats[0] : stats) as { invited: number; bonus_ai: number } | null;
  const link = `${publicEnv.siteUrl}/join/${code as string}`;
  return (
    <>
      <PageHeader title="Invite friends" description="Know someone looking for work? Send them your link. When they join, you get 10 extra AI uses every month (up to 200)." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Gift className="size-5 text-brand-600" aria-hidden /> Your invite link</CardTitle>
            <CardDescription>Anyone who signs up through it within 30 days counts as your invite.</CardDescription>
          </CardHeader>
          <CardContent>
            <ShareInvite link={link} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>So far</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <div className="rounded-3xl bg-canvas p-4">
              <Users className="size-5 text-brand-600" aria-hidden />
              <p className="mt-2 text-2xl font-black tabular-nums">{s?.invited ?? 0}</p>
              <p className="text-sm font-bold text-ink-soft">friends joined</p>
            </div>
            <div className="rounded-3xl bg-sun p-4 text-sun-ink">
              <Sparkles className="size-5" aria-hidden />
              <p className="mt-2 text-2xl font-black tabular-nums">+{s?.bonus_ai ?? 0}</p>
              <p className="text-sm font-bold">extra AI uses a month</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
