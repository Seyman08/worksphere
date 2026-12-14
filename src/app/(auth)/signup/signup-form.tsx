"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/form-controls";
import { PASSWORD_MIN, signUpSchema } from "@/lib/validation/auth";
import { signInWithGoogle, signUp } from "../actions";
import { GoogleButton } from "../google-button";

type Values = z.input<typeof signUpSchema>;

export function SignUpForm({ googleEnabled }: { googleEnabled: boolean }) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<Values>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { fullName: "", email: "", password: "", confirmPassword: "", acceptTerms: false as unknown as true },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setServerError(null);
    startTransition(async () => {
      const result = await signUp(values);
      if (result && !result.ok) setServerError(result.error);
    });
  });

  return (
    <div className="space-y-5">
      {googleEnabled ? (
        <>
          <GoogleButton action={() => signInWithGoogle("/onboarding")} onError={setServerError} />
          <div className="flex items-center gap-3 text-xs text-ink-faint">
            <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
          </div>
        </>
      ) : null}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {serverError ? <Alert tone="error">{serverError}</Alert> : null}
        <Field id="fullName" label="Full name" error={errors.fullName?.message}>
          <Input id="fullName" autoComplete="name" aria-invalid={!!errors.fullName} {...form.register("fullName")} />
        </Field>
        <Field id="email" label="Email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...form.register("email")} />
        </Field>
        <Field
          id="password"
          label="Password"
          error={errors.password?.message}
          hint={`At least ${PASSWORD_MIN} characters, with upper and lowercase letters and a number.`}
        >
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!errors.password}
            {...form.register("password")}
          />
        </Field>
        <Field id="confirmPassword" label="Confirm password" error={errors.confirmPassword?.message}>
          <Input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!errors.confirmPassword}
            {...form.register("confirmPassword")}
          />
        </Field>
        <div className="space-y-1">
          <label className="flex items-start gap-2 text-sm text-ink-soft">
            <input type="checkbox" className="mt-0.5 size-4 accent-brand-600" {...form.register("acceptTerms")} />
            <span>
              I agree to the{" "}
              <Link href="/legal/terms" className="text-brand-700 hover:underline">
                terms
              </Link>{" "}
              and{" "}
              <Link href="/legal/privacy" className="text-brand-700 hover:underline">
                privacy policy
              </Link>
              .
            </span>
          </label>
          {errors.acceptTerms ? <p className="text-sm text-danger-600">{errors.acceptTerms.message}</p> : null}
        </div>
        <Button type="submit" className="w-full" loading={pending}>
          Create account
        </Button>
      </form>
    </div>
  );
}
