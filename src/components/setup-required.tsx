import { Logo } from "@/components/brand";
import { Card, CardContent } from "@/components/ui/card";

/** Shown instead of auth/app screens when Supabase env vars are missing. */
export function SetupRequired() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <Card className="w-full max-w-lg">
        <CardContent className="space-y-4">
          <Logo />
          <h1 className="text-lg font-semibold">Connect a database to continue</h1>
          <p className="text-sm text-ink-soft">
            Sign-up and sign-in need Supabase. Copy <code className="rounded bg-muted px-1">.env.example</code> to{" "}
            <code className="rounded bg-muted px-1">.env.local</code>, add your project&apos;s URL and anon key, then restart
            the dev server. The README has step-by-step instructions.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
