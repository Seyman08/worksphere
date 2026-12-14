"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { openBillingPortal, startCheckout } from "@/server/billing/actions";

export function UpgradeButton({ plan, interval, label, variant = "primary" }: { plan: "pro" | "premium"; interval: "month" | "year"; label: string; variant?: "primary" | "secondary" }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <Button
        size="sm"
        variant={variant}
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await startCheckout({ plan, interval });
            if (r && !r.ok) setError(r.error);
          })
        }
      >
        {label}
      </Button>
      {error ? <p className="mt-1 text-xs text-danger-600">{error}</p> : null}
    </div>
  );
}

export function ManageBillingButton() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <Button
        size="sm"
        variant="secondary"
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await openBillingPortal();
            if (r && !r.ok) setError(r.error);
          })
        }
      >
        Manage billing
      </Button>
      {error ? <p className="mt-1 text-xs text-danger-600">{error}</p> : null}
    </div>
  );
}
