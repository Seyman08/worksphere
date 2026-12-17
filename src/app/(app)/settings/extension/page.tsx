import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { CreateToken, RevokeToken } from "@/components/extension/token-controls";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Browser extension" };
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "never");

export default async function ExtensionSettingsPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("extension_tokens")
    .select("id, name, token_prefix, created_at, last_used_at")
    .eq("user_id", user.id)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });

  return (
    <>
      <Link href="/settings" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Settings
      </Link>
      <PageHeader title="Browser extension" description="Save a job from any website in one click, and fill in application forms with your profile details. Works in Chrome, Edge and Brave." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>1. Add the extension</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-ink-soft">
            <p>Until it&apos;s in the Chrome Web Store:</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                Open <code className="rounded bg-muted px-1">chrome://extensions</code> (or <code className="rounded bg-muted px-1">edge://extensions</code>).
              </li>
              <li>Turn on <strong>Developer mode</strong> (top right).</li>
              <li>
                Click <strong>Load unpacked</strong> and choose the <code className="rounded bg-muted px-1">extension</code> folder from the Worksphere project.
              </li>
              <li>Pin it: click the puzzle icon in the toolbar, then the pin next to Worksphere.</li>
            </ol>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>2. Connect it to your account</CardTitle>
            <CardDescription>Create a code, then paste it into the extension. Each browser gets its own code, and you can disconnect any of them here.</CardDescription>
          </CardHeader>
          <CardContent>
            <CreateToken />
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Connected browsers</CardTitle>
        </CardHeader>
        <CardContent>
          {(data ?? []).length ? (
            <ul className="divide-y divide-line text-sm">
              {(data ?? []).map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <p className="font-medium">{t.name}</p>
                    <p className="text-xs text-ink-faint">
                      Code {t.token_prefix}… · created {fmt(t.created_at)} · last used {fmt(t.last_used_at)}
                    </p>
                  </div>
                  <RevokeToken id={t.id} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-faint">None yet.</p>
          )}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>What it can see</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm text-ink-soft">
          <p>The extension only reads a page when you click its button, and only that page. It doesn&apos;t watch your browsing.</p>
          <p>Filling a form puts your name, email, phone, location, job title, company and website into empty fields. It never fills passwords or uploads files, never changes what you&apos;ve typed, and never submits anything.</p>
        </CardContent>
      </Card>
    </>
  );
}
