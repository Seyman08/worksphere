import type { Metadata } from "next";
import Link from "next/link";
import { FileUp, Layers } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { toFormValues } from "@/components/forms/field-config";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOnboardedUser } from "@/lib/auth/session";
import { COUNTRIES } from "@/lib/countries";
import { profileCompletion } from "@/lib/profile-completion";
import { loadProfile } from "./load-profile";
import { PhotoUploader } from "./photo-uploader";
import { personalFields, professionalFields } from "./profile-fields";
import { RecordSection } from "./record-section";
import { SectionForm } from "./section-form";
import { SkillsSection } from "./skills-section";

export const metadata: Metadata = { title: "My Profile" };

const SECTIONS = [
  ["personal", "Personal"],
  ["professional", "Preferences"],
  ["skills", "Skills"],
  ["experience", "Experience"],
  ["education", "Education"],
  ["certification", "Certifications"],
  ["portfolio", "Portfolio"],
] as const;

export default async function ProfilePage() {
  const user = await requireOnboardedUser();
  const data = await loadProfile(user.id);

  const { count: cvCount } = await data.supabase
    .from("documents")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("kind", "cv")
    .is("deleted_at", null);

  const timeZones = Intl.supportedValuesOf("timeZone").map((z) => ({ value: z, label: z.replace(/_/g, " ") }));
  const countries = COUNTRIES.map((c) => ({ value: c.code, label: c.name }));
  const pFields = personalFields(countries, timeZones);

  const completion = profileCompletion({
    fullName: user.fullName,
    headline: (data.profile?.headline as string) ?? null,
    summary: (data.profile?.summary as string) ?? null,
    country: (data.profile?.country as string) ?? null,
    preferredTitles: (data.profile?.preferred_titles as string[]) ?? [],
    skillsCount: data.skills.length,
    experienceCount: data.experiences.length,
    educationCount: data.educations.length,
    hasCv: (cvCount ?? 0) > 0,
  });

  return (
    <>
      <PageHeader
        title="My Profile"
        description="Everything here is reused for your CVs, applications and proposals. Only you can see it."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/profile/import" className={buttonVariants()}>
              <FileUp aria-hidden /> Fill from my CV
            </Link>
            <Link href="/profile/variants" className={buttonVariants({ variant: "secondary" })}>
              <Layers aria-hidden /> Profile versions ({data.variants.length})
            </Link>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[180px_1fr]">
        <nav aria-label="Profile sections" className="hidden lg:block">
          <div className="sticky top-20 space-y-4">
            <div>
              <p className="text-xs text-ink-faint">Profile strength</p>
              <p className="text-2xl font-semibold tabular-nums">{completion.percent}%</p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-brand-600" style={{ width: `${completion.percent}%` }} />
              </div>
            </div>
            <ul className="space-y-1 text-sm">
              {SECTIONS.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} className="block rounded px-2 py-1 text-ink-soft hover:bg-muted hover:text-ink">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        <div className="min-w-0 space-y-6">
          {completion.missing.length > 0 ? (
            <Card className="border-brand-200 bg-brand-50/50 lg:hidden">
              <CardContent className="py-4 text-sm">
                <span className="font-semibold">{completion.percent}% complete.</span> Next: {completion.missing[0]?.label.toLowerCase()}.
              </CardContent>
            </Card>
          ) : null}

          <Card id="personal" className="scroll-mt-20">
            <CardHeader>
              <CardTitle>Personal details</CardTitle>
              <CardDescription>
                Name and email are managed in{" "}
                <Link href="/settings" className="text-brand-700 hover:underline">
                  Settings
                </Link>
                .
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <PhotoUploader photoUrl={data.photoUrl} name={user.fullName ?? user.email} />
              <SectionForm section="personal" fields={pFields} defaults={toFormValues(pFields, data.profile)} />
            </CardContent>
          </Card>

          <Card id="professional" className="scroll-mt-20">
            <CardHeader>
              <CardTitle>Work preferences</CardTitle>
              <CardDescription>What you&apos;re looking for. Used for matching; nothing here is shared with employers.</CardDescription>
            </CardHeader>
            <CardContent>
              <SectionForm section="professional" fields={professionalFields} defaults={toFormValues(professionalFields, data.profile)} />
            </CardContent>
          </Card>

          <SkillsSection skills={data.skills} />
          <RecordSection kind="experience" rows={data.experiences} />
          <RecordSection kind="education" rows={data.educations} />
          <RecordSection kind="certification" rows={data.certifications} />
          <RecordSection kind="portfolio" rows={data.portfolio} />
        </div>
      </div>
    </>
  );
}
