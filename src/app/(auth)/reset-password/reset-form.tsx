"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/form-controls";
import { resetPasswordSchema, type ResetPasswordInput } from "@/lib/validation/auth";
import { updatePassword } from "../actions";

export function ResetPasswordForm() {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });
  const { errors } = form.formState;

  if (result?.ok) {
    return (
      <div className="space-y-4">
        <Alert tone="success">{result.text}</Alert>
        <Link href="/overview" className="text-sm font-medium text-brand-700 hover:underline">
          Go to your workspace
        </Link>
      </div>
    );
  }

  return (
    <form
      onSubmit={form.handleSubmit((values) =>
        startTransition(async () => {
          const r = await updatePassword(values);
          setResult(r.ok ? { ok: true, text: r.message ?? "Password updated." } : { ok: false, text: r.error });
        }),
      )}
      className="space-y-4"
      noValidate
    >
      {result && !result.ok ? <Alert tone="error">{result.text}</Alert> : null}
      <Field id="password" label="New password" error={errors.password?.message}>
        <Input id="password" type="password" autoComplete="new-password" {...form.register("password")} />
      </Field>
      <Field id="confirmPassword" label="Confirm new password" error={errors.confirmPassword?.message}>
        <Input id="confirmPassword" type="password" autoComplete="new-password" {...form.register("confirmPassword")} />
      </Field>
      <Button type="submit" className="w-full" loading={pending}>
        Update password
      </Button>
    </form>
  );
}
