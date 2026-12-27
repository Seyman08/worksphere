import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, CalendarDays, ExternalLink, Flag, MapPin, Wallet } from "lucide-react";
import { Logo } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";
import { ShareButton } from "@/components/discover/share-button";
import { getCurrentUser } from "@/lib/auth/session";
import { publicEnv } from "@/lib/env";
import { formatDate, formatPay, relativeDate } from "@/lib/format";
import { cleanDescription } from "@/lib/text";
import { NOT_FOR_SEARCH_ENGINES, getPublicJob, type PublicJob } from "@/server/public/jobs";
import { ListingChecks } from "@/components/discover/listing-checks";
import { OfficialBadge, ReachPanel, ReplyScore } from "@/components/trust/trust-panels";
import { assessListing } from "@/lib/risk";
import { remoteReach } from "@/lib/trust";
import { replyStatsOf } from "@/server/trust/load";
import { visitorCountry } from "@/server/location";

export const revalidate = 1800;

const ARRANGEMENT: Record<string, string> = { remote: "Remote", hybrid: "Hybrid", on_site: "On-site", unspecified: "" };
const companySlug = (name: string) => encodeURIComponent(name.trim());

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const job = await getPublicJob((await params).id);
  if (!job) return { title: "Job not found", robots: { index: false } };
  const where = [job.organisation_name, job.location_text ?? ARRANGEMENT[job.arrangement]].filter(Boolean).join(" · ");
  const desc = (cleanDescription(job.description) ?? "").replace(/\s+/g, " ").slice(0, 155);
  const index = job.open && !NOT_FOR_SEARCH_ENGINES.has(job.source_key ?? "");
  return {
    title: `${job.title}${job.organisation_name ? ` at ${job.organisation_name}` : ""}`,
    description: desc || `${job.title}${where ? `, ${where}` : ""}. Apply and track it on Worksphere.`,
    alternates: { canonical: `${publicEnv.siteUrl}/jobs/${job.id}` },
    robots: index ? undefined : { index: false, follow: true },
    openGraph: { title: job.title, description: where || undefined, type: "website", url: `${publicEnv.siteUrl}/jobs/${job.id}` },
  };
}

/** Google's job listing format. Left out for sources that don't allow it. */
function jobPostingJson(job: PublicJob) {
  if (!job.open || NOT_FOR_SEARCH_ENGINES.has(job.source_key ?? "")) return null;
  const types: Record<string, string> = { full_time: "FULL_TIME", part_time: "PART_TIME", temporary: "TEMPORARY", internship: "INTERN" };
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: (cleanDescription(job.description) ?? job.title).replace(/\n/g, "<br>"),
    datePosted: job.published_at ?? job.discovered_at,
    ...(job.expires_at || job.deadline_at ? { validThrough: job.deadline_at ?? job.expires_at } : {}),
    ...(job.employment_type && types[job.employment_type] ? { employmentType: types[job.employment_type] } : {}),
    hiringOrganization: { "@type": "Organization", name: job.organisation_name ?? "Not stated" },
    ...(job.arrangement === "remote"
      ? { jobLocationType: "TELECOMMUTE", ...(job.country ? { applicantLocationRequirements: { "@type": "Country", name: job.country } } : {}) }
      : job.location_text || job.country
        ? { jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", ...(job.city ? { addressLocality: job.city } : {}), ...(job.country ? { addressCountry: job.country } : {}) } } }
        : {}),
    ...(job.salary?.currency && (job.salary.min || job.salary.max)
      ? { baseSalary: { "@type": "MonetaryAmount", currency: job.salary.currency, value: { "@type": "QuantitativeValue", ...(job.salary.min ? { minValue: job.salary.min } : {}), ...(job.salary.max ? { maxValue: job.salary.max } : {}), unitText: (job.salary.period ?? "year").toUpperCase() } } }
      : {}),
  };
}

export default async function PublicJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [job, user] = await Promise.all([getPublicJob(id), getCurrentUser()]);
  if (!job) notFound();
  const hosted = job.source_key === "worksphere";
  const pay = job.salary ? formatPay(job.salary.min, job.salary.max, job.salary.currency, job.salary.period) : null;
  const how = ARRANGEMENT[job.arrangement] ?? "";
  const place = [job.location_text, job.location_text?.toLowerCase().includes(how.toLowerCase()) ? "" : how].filter(Boolean).join(" · ");
  const ld = jobPostingJson(job);
  const inApp = `/discover/${job.id}`;
  const description = cleanDescription(job.description);
  // Scam Shield, reply score and "can they pay you here", for everyone.
  const [reply, viewerCountry] = await Promise.all([replyStatsOf(job.organisation_name), visitorCountry().catch(() => null)]);
  const assessment = assessListing({
    title: job.title,
    description: job.description,
    organisationName: job.organisation_name,
    sourceKind: job.source_kind,
    sourceName: job.source_name,
    isUserSubmitted: false,
    openReports: job.open_reports,
  });
  const reach = remoteReach({ arrangement: job.arrangement, country: job.country, location_text: job.location_text, description: job.description, employment_type: job.employment_type }, viewerCountry);

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Logo href="/" />
        {user ? (
          <Link href="/overview" className={buttonVariants({ variant: "secondary", size: "sm" })}>My Home</Link>
        ) : (
          <div className="flex gap-2">
            <Link href={`/login?next=${encodeURIComponent(inApp)}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>Sign in</Link>
            <Link href="/signup" className={buttonVariants({ size: "sm" })}>Join free</Link>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 pb-16 sm:px-6">
        {ld ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} /> : null}
        <section className="rounded-[1.75rem] bg-surface p-5 sm:p-8">
          {!job.open ? <p className="mb-3 inline-flex rounded-full bg-danger-50 px-3 py-1 text-xs font-black text-danger-900">This job has closed</p> : null}
          <h1 className="text-xl font-black leading-tight sm:text-3xl">{job.title}</h1>
          {job.source_kind === "ats_board" ? <div className="mt-2"><OfficialBadge company={job.organisation_name} /></div> : null}
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold text-ink-soft">
            {job.organisation_name ? (
              <li className="flex items-center gap-1.5">
                <Building2 className="size-4 shrink-0" aria-hidden />
                <Link href={`/companies/${companySlug(job.organisation_name)}`} className="underline-offset-2 hover:underline">{job.organisation_name}</Link>
              </li>
            ) : null}
            {place ? <li className="flex items-center gap-1.5"><MapPin className="size-4 shrink-0" aria-hidden />{place}</li> : null}
            {pay ? <li className="flex items-center gap-1.5"><Wallet className="size-4 shrink-0" aria-hidden />{pay}</li> : null}
            <li className="flex items-center gap-1.5"><CalendarDays className="size-4 shrink-0" aria-hidden />Posted {relativeDate(job.published_at ?? job.discovered_at)?.toLowerCase()}</li>
          </ul>
          {job.open ? (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {hosted ? (
                <Link href={`${inApp}/apply`} className={buttonVariants({ size: "lg" })}>Apply on Worksphere</Link>
              ) : job.apply_url ? (
                <a href={user ? `/go/${job.id}` : job.apply_url} target="_blank" rel="noopener" className={buttonVariants({ size: "lg" })}>
                  Apply{job.source_name ? ` on ${job.source_name}` : ""} <ExternalLink aria-hidden />
                </a>
              ) : null}
              <Link href={user ? inApp : `/login?next=${encodeURIComponent(inApp)}`} className={buttonVariants({ variant: "secondary", size: "lg" })}>
                {user ? "Save and track it" : "Save it free"}
              </Link>
              <ShareButton path={`/jobs/${job.id}`} title={job.title} />
            </div>
          ) : (
            <Link href="/signup" className={`${buttonVariants()} mt-5`}>Find open jobs like this</Link>
          )}
          {job.source_key === "himalayas" ? (
            <p className="mt-3 text-xs font-bold text-ink-soft">Job data from <a href="https://himalayas.app" target="_blank" rel="noopener" className="underline">Himalayas</a></p>
          ) : null}
          {job.deadline_at ? <p className="mt-3 text-sm font-bold">Closing date: {formatDate(job.deadline_at)}</p> : null}
        </section>

        <div className="grid gap-4 md:grid-cols-2">
          <ListingChecks assessment={assessment} />
          <div className="space-y-4">
            <ReachPanel reach={reach} />
            <ReplyScore stats={reply} company={job.organisation_name} />
            <Link
              href={user ? `${inApp}#report` : `/login?next=${encodeURIComponent(`${inApp}#report`)}`}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-soft hover:text-ink"
            >
              <Flag className="size-4" aria-hidden /> Report this job
            </Link>
          </div>
        </div>
        <section className="rounded-[1.75rem] bg-surface p-5 sm:p-8">
          <h2 className="text-base font-black sm:text-lg">About this job</h2>
          {description ? (
            <div className="mt-3 whitespace-pre-line break-words text-sm leading-relaxed">{description}</div>
          ) : (
            <p className="mt-3 text-sm text-ink-soft">The employer didn&apos;t include a description. Open the original listing for details.</p>
          )}
        </section>

        {!user ? (
          <section className="rounded-[1.75rem] bg-brand-600 p-5 text-white sm:p-8">
            <h2 className="text-lg font-black">Get jobs like this every day</h2>
            <p className="mt-1 text-sm text-white/85">Worksphere finds open jobs that fit your profile, checks they&apos;re still open, and keeps track of everything you apply for. Free.</p>
            <Link href="/signup" className="mt-4 inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-black text-[#12193a]">Join Worksphere free</Link>
          </section>
        ) : null}
      </main>
    </div>
  );
}
