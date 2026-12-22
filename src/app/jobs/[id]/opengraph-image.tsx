import { ImageResponse } from "next/og";
import { OG_SIZE, OgCard, ogFonts } from "@/lib/og-card";
import { formatPay } from "@/lib/format";
import { getPublicJob } from "@/server/public/jobs";

export const alt = "A job on Worksphere";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 1800;

const ARRANGEMENT: Record<string, string> = { remote: "Remote", hybrid: "Hybrid", on_site: "On-site", unspecified: "" };

/** A preview of the job itself, so a shared job link shows what the job is. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const fonts = await ogFonts();
  const job = await getPublicJob((await params).id).catch(() => null);
  if (!job) return new ImageResponse(<OgCard title="Find jobs that are actually still open." />, { ...size, fonts });
  const how = ARRANGEMENT[job.arrangement] ?? "";
  const place = [job.location_text, job.location_text?.toLowerCase().includes(how.toLowerCase()) ? "" : how].filter(Boolean).join(" · ");
  // The preview font has no ₦ sign, so write the code instead.
  const pay = job.salary ? formatPay(job.salary.min, job.salary.max, job.salary.currency, job.salary.period)?.replace(/₦/g, "NGN ") ?? null : null;
  const lines = [job.organisation_name, place.length > 70 ? `${place.slice(0, 68)}…` : place, pay].filter((l): l is string => Boolean(l));
  return new ImageResponse(
    <OgCard eyebrow={job.open ? "Checked open" : "Closed"} title={job.title.length > 90 ? `${job.title.slice(0, 88)}…` : job.title} lines={lines} footer="Apply, save it and track it free on Worksphere" />,
    { ...size, fonts },
  );
}
