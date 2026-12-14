"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, Field, Input } from "@/components/ui/form-controls";
import type { ActionResult } from "@/lib/action-result";
import { WORK_MODES, WORK_MODE_LABELS } from "@/lib/validation/onboarding";
import {
  accountSchema,
  notificationPrefsSchema,
  type AccountInput,
  type NotificationPrefsInput,
} from "@/lib/validation/settings";
import { deleteAccount, signOutEverywhere, updateAccount, updateNotificationPrefs } from "./actions";

function useActionStatus() {
  const [status, setStatus] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<ActionResult | void>) =>
    startTransition(async () => {
      setStatus(null);
      const r = await fn();
      if (r) setStatus(r.ok ? { tone: "success", text: r.message ?? "Saved." } : { tone: "error", text: r.error });
    });
  return { status, pending, run };
}

export function AccountForm({ defaults }: { defaults: AccountInput }) {
  const { status, pending, run } = useActionStatus();
  const form = useForm<AccountInput>({ resolver: zodResolver(accountSchema), defaultValues: defaults });
  return (
    <form onSubmit={form.handleSubmit((v) => run(() => updateAccount(v)))} className="max-w-md space-y-4" noValidate>
      {status ? <Alert tone={status.tone}>{status.text}</Alert> : null}
      <Field id="fullName" label="Name" error={form.formState.errors.fullName?.message}>
        <Input id="fullName" {...form.register("fullName")} />
      </Field>
      <Field id="primaryMode" label="Main focus" hint="This only changes what we show first. You can always see every type of work.">
        <select id="primaryMode" className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm" {...form.register("primaryMode")}>
          {WORK_MODES.map((m) => (
            <option key={m} value={m}>
              {WORK_MODE_LABELS[m].title}
            </option>
          ))}
        </select>
      </Field>
      <Button type="submit" loading={pending}>
        Save changes
      </Button>
    </form>
  );
}

export function NotificationForm({ defaults }: { defaults: NotificationPrefsInput }) {
  const { status, pending, run } = useActionStatus();
  const form = useForm<NotificationPrefsInput>({ resolver: zodResolver(notificationPrefsSchema), defaultValues: defaults });
  const toggles = [
    { name: "inApp", label: "In-app notifications" },
    { name: "email", label: "Email notifications" },
    { name: "browser", label: "Browser notifications (you'll be asked for permission when they're turned on)" },
  ] as const;
  return (
    <form onSubmit={form.handleSubmit((v) => run(() => updateNotificationPrefs(v)))} className="max-w-md space-y-4">
      {status ? <Alert tone={status.tone}>{status.text}</Alert> : null}
      {toggles.map((t) => (
        <label key={t.name} className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="size-4 accent-brand-600" {...form.register(t.name)} />
          {t.label}
        </label>
      ))}
      <Field id="emailDigest" label="Email frequency">
        <select id="emailDigest" className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm" {...form.register("emailDigest")}>
          <option value="instant">As it happens</option>
          <option value="daily">Daily summary</option>
          <option value="weekly">Weekly summary</option>
          <option value="off">Never</option>
        </select>
      </Field>
      <Button type="submit" loading={pending}>
        Save notification settings
      </Button>
    </form>
  );
}

export function SessionsCard() {
  const { pending, run } = useActionStatus();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Sessions</CardTitle>
        <CardDescription>Signed in somewhere you don&apos;t recognise? Sign out of every device, including this one.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="secondary" loading={pending} onClick={() => run(() => signOutEverywhere())}>
          Sign out everywhere
        </Button>
      </CardContent>
    </Card>
  );
}

export function DangerZone({ email }: { email: string }) {
  const { status, pending, run } = useActionStatus();
  const [confirmEmail, setConfirmEmail] = useState("");
  const matches = confirmEmail.trim().toLowerCase() === email.toLowerCase();
  return (
    <Card className="border-danger-200">
      <CardHeader>
        <CardTitle>Delete account</CardTitle>
        <CardDescription>
          This permanently deletes your profile, applications, documents and everything else. It can&apos;t be undone. Download
          your data first if you want to keep a copy.
        </CardDescription>
      </CardHeader>
      <CardContent className="max-w-md space-y-4">
        {status?.tone === "error" ? <Alert tone="error">{status.text}</Alert> : null}
        <Field id="confirmEmail" label={`Type ${email} to confirm`}>
          <Input id="confirmEmail" value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} autoComplete="off" />
        </Field>
        <Button variant="danger" disabled={!matches} loading={pending} onClick={() => run(() => deleteAccount({ confirmEmail }))}>
          Permanently delete my account
        </Button>
      </CardContent>
    </Card>
  );
}
