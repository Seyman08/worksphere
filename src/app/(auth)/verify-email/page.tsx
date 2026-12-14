import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck } from "lucide-react";

export const metadata: Metadata = { title: "Check your email" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  return (
    <div className="space-y-4 text-center">
      <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <MailCheck className="size-6" aria-hidden />
      </div>
      <h1 className="text-xl font-semibold">Check your email</h1>
      <p className="text-sm text-ink-soft">
        We&apos;ve sent a confirmation link to {email ? <strong className="text-ink">{email}</strong> : "your inbox"}. Open it
        to finish setting up your account.
      </p>
      <p className="text-sm text-ink-faint">
        No email after a few minutes? Check your spam folder, or{" "}
        <Link href="/signup" className="text-brand-700 hover:underline">
          try signing up again
        </Link>
        .
      </p>
    </div>
  );
}
