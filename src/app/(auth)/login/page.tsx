import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/ui/form-controls";
import { publicEnv } from "@/lib/env";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  link_invalid: "That link is invalid or has expired. Request a new one.",
  oauth_failed: "Google sign-in didn't complete. Please try again.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Welcome back</h1>
        <p className="text-sm text-ink-soft">Sign in to your workspace.</p>
      </div>
      {error && ERRORS[error] ? <Alert tone="error">{ERRORS[error]}</Alert> : null}
      <LoginForm next={next} googleEnabled={publicEnv.googleAuthEnabled} />
      <p className="text-center text-sm text-ink-soft">
        New here?{" "}
        <Link className="font-medium text-brand-700 hover:underline" href="/signup">
          Create an account
        </Link>
      </p>
    </div>
  );
}
