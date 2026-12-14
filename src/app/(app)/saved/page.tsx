import type { Metadata } from "next";
import Link from "next/link";
import { Bookmark } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { payFor } from "@/components/discover/opportunity-card";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Alert } from "@/components/ui/form-controls";
import { requireOnboardedUser } from "@/lib/auth/session";
import { ARRANGEMENT_LABELS, CATEGORY_LABELS } from "@/lib/discovery-params";
import { getEntitlements } from "@/lib/entitlements";
import { KIND_META, type PipelineKind } from "@/lib/pipeline";
import { createClient } from "@/lib/supabase/server";
import { Collections } from "./collections";
import { SavedItem, type SavedRow } from "./saved-item";

export const metadata: Metadata = { title: "Saved" };

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export default async function SavedPage({ searchParams }: { searchParams: Promise<{ collection?: string; sort?: string }> }) {
  const user = await requireOnboardedUser();
  const { collection: rawCollection, sort } = await searchParams;
  const supabase = await createClient();

  const [{ data, error }, { data: collections }, { data: tracked }, entitlements] = await Promise.all([
    supabase
      .from("saved_opportunities")
      .select(
        "id, created_at, priority, notes, follow_up_at, collection_id, opportunity:opportunities(id, title, category, organisation_name, location_text, arrangement, status, is_user_submitted, employment_details(*), freelance_details(*))",
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase.from("opportunity_collections").select("id, name").eq("user_id", user.id).order("name"),
    supabase.from("applications").select("id, kind, opportunity_id").eq("user_id", user.id).is("deleted_at", null).not("opportunity_id", "is", null),
    getEntitlements(supabase, user.id),
  ]);

  const trackedByOpp = new Map((tracked ?? []).map((t) => [t.opportunity_id as string, { id: t.id as string, base: KIND_META[t.kind as PipelineKind].base }]));
  const all: SavedRow[] = ((data ?? []) as Record<string, unknown>[])
    .flatMap((r): SavedRow[] => {
      type Obj = Record<string, unknown>;
      const o = one<Obj>(r.opportunity as Obj | Obj[] | null);
      if (!o) return [];
      const e = one<Obj>(o.employment_details as Obj | Obj[] | null);
      const f = one<Obj>(o.freelance_details as Obj | Obj[] | null);
      const pay = payFor({
        salary_min: n(e?.salary_min), salary_max: n(e?.salary_max), salary_currency: (e?.salary_currency as string) ?? null, salary_period: (e?.salary_period as string) ?? null,
        budget_min: n(f?.budget_min), budget_max: n(f?.budget_max), hourly_min: n(f?.hourly_min), hourly_max: n(f?.hourly_max), freelance_currency: (f?.currency as string) ?? null,
      });
      return [{
        id: r.id as string,
        created_at: r.created_at as string,
        priority: Number(r.priority),
        notes: (r.notes as string) ?? null,
        follow_up_at: (r.follow_up_at as string) ?? null,
        collection_id: (r.collection_id as string) ?? null,
        tracked: trackedByOpp.get(o.id as string) ?? null,
        opportunity: {
          id: o.id as string,
          title: o.title as string,
          category: o.category as string,
          status: o.status as string,
          is_user_submitted: Boolean(o.is_user_submitted),
          summary: [o.organisation_name, CATEGORY_LABELS[o.category as string], (o.location_text as string) ?? ARRANGEMENT_LABELS[o.arrangement as string], pay]
            .filter(Boolean)
            .join(" · "),
        },
      }];
    });

  const valid = new Set((collections ?? []).map((c) => c.id));
  const current = rawCollection === "none" ? "none" : rawCollection && valid.has(rawCollection) ? rawCollection : null;
  const rows = all
    .filter((r) => current === null || (current === "none" ? !r.collection_id : r.collection_id === current))
    .sort((a, b) =>
      sort === "priority"
        ? a.priority - b.priority
        : sort === "follow_up"
          ? (a.follow_up_at ?? "9999").localeCompare(b.follow_up_at ?? "9999")
          : b.created_at.localeCompare(a.created_at),
    );
  const counts: Record<string, number> = { all: all.length, none: all.filter((r) => !r.collection_id).length };
  for (const r of all) if (r.collection_id) counts[r.collection_id] = (counts[r.collection_id] ?? 0) + 1;
  const qs = (s: string) => `/saved?${new URLSearchParams({ ...(current ? { collection: current } : {}), sort: s })}`;

  return (
    <>
      <PageHeader
        title="Saved"
        description={`Opportunities you're keeping an eye on. ${all.length} of ${entitlements.limits.saved_opportunities ?? 0} on your plan.`}
        actions={
          <Link href="/discover" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            Find more
          </Link>
        }
      />
      {error ? (
        <Alert tone="error">We couldn&apos;t load your saved opportunities. Refresh to try again.</Alert>
      ) : all.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title="Nothing saved yet"
          description="Save opportunities from Discover to keep them here, organise them into collections, and turn them into applications when you're ready."
          action={
            <Link href="/discover" className={buttonVariants({ size: "sm" })}>
              Discover opportunities
            </Link>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
          <aside>
            <Collections collections={collections ?? []} current={current} counts={counts} />
          </aside>
          <section className="min-w-0 space-y-3">
            <div className="flex items-center justify-end gap-2 text-sm">
              <span className="text-ink-faint">Sort:</span>
              {[
                ["newest", "Newest"],
                ["priority", "Priority"],
                ["follow_up", "Follow-up date"],
              ].map(([v, l]) => (
                <Link key={v} href={qs(v!)} className={(sort ?? "newest") === v ? "font-medium text-brand-700" : "text-ink-soft hover:text-ink"}>
                  {l}
                </Link>
              ))}
            </div>
            {rows.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-ink-soft">Nothing in this collection yet. Open an item&apos;s notes panel to move it here.</p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {rows.map((row) => (
                  <SavedItem key={row.id} row={row} collections={collections ?? []} />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
