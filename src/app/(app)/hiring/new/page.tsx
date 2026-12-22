import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { PostForm } from "@/components/hiring/post-form";
import { EMPTY_POST } from "@/lib/hiring";
import { Card, CardContent } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { COUNTRIES } from "@/lib/countries";
import { CURRENCIES } from "@/app/(app)/profile/profile-fields";

export const metadata: Metadata = { title: "New post" };

export default async function NewPostPage() {
  const user = await requireOnboardedUser();
  return (
    <>
      <Link href="/hiring" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to Hiring
      </Link>
      <PageHeader title="New post" description="Save a draft first. You can change it until you send it for review." />
      <Card>
        <CardContent>
          <PostForm postId={null} initial={{ ...EMPTY_POST, company_name: user.fullName ?? "" }} countries={COUNTRIES.map((c) => ({ value: c.code, label: c.name }))} currencies={CURRENCIES} />
        </CardContent>
      </Card>
    </>
  );
}
