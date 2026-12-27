import type { Metadata } from "next";
import Link from "next/link";
import { PackList, type PackCard } from "@/components/apply-pack/pack-list";
import { requireOnboardedUser } from "@/lib/auth/session";
import { loadApplyPack } from "@/server/apply-pack";

export const metadata: Metadata = { title: "Apply Pack" };
export const maxDuration = 60;

export default async function ApplyPackPage() {
  const user = await requireOnboardedUser();
  const { items, size, profileIsEmpty } = await loadApplyPack(user.id);
  const cards: PackCard[] = items.map((i) => ({
    id: i.row.id,
    title: i.row.title,
    company: i.row.organisation_name,
    place: i.row.location_text,
    score: i.row.match.score,
    kind: i.kind,
    state: i.state,
    recordId: i.recordId,
  }));

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-black sm:text-3xl">Today&apos;s Apply Pack</h1>
      <p className="mt-1 max-w-2xl text-sm text-ink-soft">
        Your {size} best open matches you haven&apos;t applied to yet. One click gets a CV tailored to each job, from your real profile. Check
        it, then apply on the company&apos;s site. Nothing is ever sent without you.
      </p>
      <div className="mt-6">
        {cards.length ? (
          <PackList cards={cards} />
        ) : (
          <div className="rounded-3xl bg-surface p-5 text-sm">
            <p className="font-black">{profileIsEmpty ? "Add a little to your profile first" : "No new matches today"}</p>
            <p className="mt-1 text-ink-soft">
              {profileIsEmpty
                ? "Your pack is built from your target roles and skills. Upload your CV and we'll fill them in."
                : "We're searching more job sites for your roles. Check back in a little while."}
            </p>
            <Link href={profileIsEmpty ? "/profile/import" : "/discover"} className="mt-3 inline-block font-black text-brand-700 underline underline-offset-4">
              {profileIsEmpty ? "Upload my CV" : "Browse all jobs"}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
