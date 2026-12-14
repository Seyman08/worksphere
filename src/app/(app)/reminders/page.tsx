import type { Metadata } from "next";
import Link from "next/link";
import { Bell } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { ReminderForm } from "@/components/reminders/reminder-form";
import { ReminderItem } from "@/components/reminders/reminder-item";
import { groupReminders, toReminderView } from "@/components/reminders/to-view";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { deliverAndCountUnread, loadReminders } from "@/server/reminders/queries";

export const metadata: Metadata = { title: "Reminders" };

const SECTIONS = [
  ["overdue", "Overdue"],
  ["today", "Today"],
  ["week", "Next 7 days"],
  ["later", "Later"],
] as const;

export default async function RemindersPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const user = await requireOnboardedUser();
  const { done } = await searchParams;
  await deliverAndCountUnread();
  const supabase = await createClient();
  const [open, all, { data: records }] = await Promise.all([
    loadReminders(user.id),
    done ? loadReminders(user.id, { includeDone: true, limit: 500 }) : Promise.resolve([]),
    supabase.from("applications").select("id, title, organisation_name").eq("user_id", user.id).is("deleted_at", null).order("updated_at", { ascending: false }).limit(100),
  ]);
  const now = new Date();
  const groups = groupReminders(open.map((r) => toReminderView(r, now.getTime())), now);
  const completed = all.filter((r) => r.completed_at).sort((a, b) => Date.parse(b.completed_at!) - Date.parse(a.completed_at!)).slice(0, 30);

  return (
    <>
      <PageHeader title="Reminders" description="Follow-ups, interviews and deadlines. Dates you add to applications and saved listings create reminders automatically." />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="min-w-0 space-y-6">
          {open.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center">
              <Bell className="mx-auto size-8 text-brand-600" aria-hidden />
              <p className="mt-3 font-medium">Nothing coming up</p>
              <p className="mt-1 text-sm text-ink-soft">Add a reminder, or set a follow-up date or interview on an application and it will appear here.</p>
            </div>
          ) : (
            SECTIONS.filter(([key]) => groups[key].length).map(([key, label]) => (
              <Card key={key}>
                <CardHeader>
                  <CardTitle className={key === "overdue" ? "text-danger-600" : undefined}>
                    {label} ({groups[key].length})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="divide-y divide-line">
                    {groups[key].map((v) => (
                      <ReminderItem key={v.id} r={v} />
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))
          )}
          {done ? (
            <Card>
              <CardHeader>
                <CardTitle>Recently done</CardTitle>
              </CardHeader>
              <CardContent>
                {completed.length ? (
                  <ul className="divide-y divide-line">
                    {completed.map((r) => (
                      <ReminderItem key={r.id} r={toReminderView(r, now.getTime())} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-ink-faint">Nothing completed yet.</p>
                )}
              </CardContent>
            </Card>
          ) : (
            <Link href="/reminders?done=1" className="text-sm text-brand-700 hover:underline">
              Show completed reminders
            </Link>
          )}
        </section>
        <aside className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>New reminder</CardTitle>
            </CardHeader>
            <CardContent>
              <ReminderForm compact records={(records ?? []).map((r) => ({ id: r.id, label: [r.title, r.organisation_name].filter(Boolean).join(" at ") }))} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>How you&apos;re told</CardTitle>
              <CardDescription>
                When a reminder is due it appears under the bell at the top of every page. Email reminders are sent if the site has email set up and they&apos;re on in{" "}
                <Link href="/settings" className="underline">
                  Settings
                </Link>
                .
              </CardDescription>
            </CardHeader>
          </Card>
        </aside>
      </div>
    </>
  );
}
