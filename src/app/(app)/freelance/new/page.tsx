import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { RecordForm } from "@/components/pipeline/record-form";
import { Card, CardContent } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { KIND_META } from "@/lib/pipeline";

export const metadata: Metadata = { title: "Add project" };

export default async function Page() {
  await requireOnboardedUser();
  const meta = KIND_META.freelance;
  return (
    <>
      <Link href={meta.base} className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to {meta.title}
      </Link>
      <PageHeader
        title={meta.newLabel}
        description="For a client project you're pitching for. To track one from Discover, open it and choose Track as project."
      />
      <Card>
        <CardContent>
          <RecordForm kind="freelance" />
        </CardContent>
      </Card>
    </>
  );
}
