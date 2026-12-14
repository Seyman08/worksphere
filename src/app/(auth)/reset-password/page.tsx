import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/ui/form-controls";
import { createClient } from "@/lib/supabase/server";
import { ResetPasswordForm } from "./reset-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage() {
  // The recovery link signs the user in via /auth/confirm before landing here.
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      {data.user ? (
        <ResetPasswordForm />
      ) : (
        <Alert tone="error">
          This reset link is invalid or has expired.{" "}
          <Link href="/forgot-password" className="font-medium underline">
            Request a new one
          </Link>
          .
        </Alert>
      )}
    </div>
  );
}
