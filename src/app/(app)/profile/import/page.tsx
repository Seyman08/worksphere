import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { requireOnboardedUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { CvImporter } from "./cv-importer";

export const metadata: Metadata = { title: "Fill my profile from my CV" };
export const maxDuration = 60;

export default async function ImportCvPage() {
  const user = await requireOnboardedUser();
  const supabase = await createClient();
  const { data: docs } = await supabase
    .from("documents")
    .select("id, name, updated_at")
    .eq("user_id", user.id)
    .eq("kind", "cv")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(10);
  return (
    <>
      <Link href="/profile" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> My Profile
      </Link>
      <PageHeader title="Fill my profile from my CV" description="We read your CV and suggest your roles, skills, work history and education. You check everything before it's saved." />
      <CvImporter docs={(docs ?? []).map((d) => ({ id: d.id as string, name: d.name as string }))} />
    </>
  );
}
