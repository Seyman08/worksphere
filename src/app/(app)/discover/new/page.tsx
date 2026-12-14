import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { COUNTRIES } from "@/lib/countries";
import { SubmitForm } from "./submit-form";

export const metadata: Metadata = { title: "Add an opportunity" };

export default async function NewOpportunityPage() {
  await requireOnboardedUser();
  return (
    <>
      <Link href="/discover" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to Discover
      </Link>
      <PageHeader
        title="Add an opportunity you found"
        description="Found something on LinkedIn, a company site, WhatsApp or anywhere else? Add it here to track it with everything else. Only you can see it."
      />
      <Card>
        <CardContent>
          <SubmitForm countries={COUNTRIES.map((c) => ({ value: c.code, label: c.name }))} />
        </CardContent>
      </Card>
    </>
  );
}
