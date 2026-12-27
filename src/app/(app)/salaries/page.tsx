import type { Metadata } from "next";
import { PageHeader } from "@/components/app/page-header";
import { SalaryPanel } from "@/components/trust/trust-panels";
import { DeleteSalary, SalaryForm } from "@/components/trust/trust-forms";
import { requireOnboardedUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { visitorCountry } from "@/server/location";
import { salaryFor } from "@/server/trust/load";

export const metadata: Metadata = { title: "Salaries" };

const CURRENCY_FOR: Record<string, string> = { NG: "NGN", GB: "GBP", US: "USD", GH: "GHS", KE: "KES", ZA: "ZAR", CA: "CAD" };

/** Real pay, shared anonymously by members: look up a role, and add yours. */
export default async function SalariesPage({ searchParams }: { searchParams: Promise<{ role?: string; city?: string }> }) {
  const user = await requireOnboardedUser();
  const { role = "", city = "" } = await searchParams;
  const supabase = await createClient();
  const country = (await visitorCountry(user.id).catch(() => null)) ?? "NG";
  const [{ data: mine }, rows] = await Promise.all([
    supabase.from("salary_reports").select("id, role_title, city, currency, monthly_amount, created_at").eq("user_id", user.id).order("created_at", { ascending: false }),
    role.trim() ? salaryFor(supabase, role.trim().slice(0, 120), country, city.trim().slice(0, 80) || null) : Promise.resolve([]),
  ]);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Salaries" description="Real pay, shared anonymously by Worksphere members. Look up a role before an interview or an offer, and add yours to help others." />

      <form className="mb-4 flex flex-wrap gap-2" action="/salaries">
        <label className="sr-only" htmlFor="sal-role">Role</label>
        <input id="sal-role" name="role" defaultValue={role} placeholder="Role, e.g. Product Manager" className="h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-sm" />
        <label className="sr-only" htmlFor="sal-city">City</label>
        <input id="sal-city" name="city" defaultValue={city} placeholder="City (optional)" className="h-11 w-40 rounded-full border border-line bg-surface px-4 text-sm" />
        <button type="submit" className="h-11 rounded-full bg-brand-600 px-5 text-sm font-black text-white">Look up</button>
      </form>
      {role.trim() ? <SalaryPanel rows={rows} role={role} city={city || null} shareHref="#share" /> : null}

      <section id="share" className="mt-6 scroll-mt-24 rounded-3xl bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-black">Share what you earn</h2>
        <p className="mb-4 mt-1 text-sm text-ink-soft">It takes a minute and stays anonymous.</p>
        <SalaryForm defaults={{ country, currency: CURRENCY_FOR[country] ?? "USD", role: role || null, city: city || null }} />
      </section>

      {mine?.length ? (
        <section className="mt-6 rounded-3xl bg-surface p-5 sm:p-6">
          <h2 className="text-base font-black">What you&apos;ve shared</h2>
          <p className="mt-1 text-xs text-ink-soft">Only you can see this list.</p>
          <ul className="mt-3 divide-y divide-line text-sm">
            {mine.map((m) => (
              <li key={m.id as string} className="flex items-center justify-between gap-3 py-2">
                <span>
                  {m.role_title as string}
                  {m.city ? `, ${m.city as string}` : ""} · {m.currency as string} {Number(m.monthly_amount).toLocaleString("en")} a month
                </span>
                <DeleteSalary id={m.id as string} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
