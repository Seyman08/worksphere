import type { Metadata } from "next";
import Link from "next/link";
import { publicEnv } from "@/lib/env";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Create your account</h1>
        <p className="text-sm text-ink-soft">Jobs, freelance projects and contracts, all in one place.</p>
      </div>
      <SignUpForm googleEnabled={publicEnv.googleAuthEnabled} />
      <p className="text-center text-sm text-ink-soft">
        Already have an account?{" "}
        <Link className="font-medium text-brand-700 hover:underline" href="/login">
          Sign in
        </Link>
      </p>
    </div>
  );
}
