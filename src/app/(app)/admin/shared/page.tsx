import type { Metadata } from "next";
import { relativeDate } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/server";
import { HideQuestions, RemoveSalary } from "./controls";

export const metadata: Metadata = { title: "Admin · Shared" };

type Questions = { id: string; organisation_name: string; role_title: string; stage: string | null; questions: string[]; hidden: boolean; created_at: string };
type Salary = { id: string; role_title: string; role_key: string; city: string | null; country: string; currency: string; monthly_amount: number; created_at: string };

/** What members shared: interview questions (hide bad ones) and salaries (remove fake ones). */
export default async function AdminSharedPage() {
  const db = createAdminClient();
  const [{ data: q }, { data: s }] = await Promise.all([
    db.from("interview_reports").select("id, organisation_name, role_title, stage, questions, hidden, created_at").order("created_at", { ascending: false }).limit(100),
    db.from("salary_reports").select("id, role_title, role_key, city, country, currency, monthly_amount, created_at").order("created_at", { ascending: false }).limit(200),
  ]);
  const questions = (q ?? []) as Questions[];
  const salaries = ((s ?? []) as Salary[]).map((x) => ({ ...x, monthly_amount: Number(x.monthly_amount) }));

  // Flags a figure far from others in the same role and currency (3x above or below the typical one).
  const groups = new Map<string, number[]>();
  for (const x of salaries) {
    const k = `${x.role_key}|${x.country}|${x.currency}`;
    groups.set(k, [...(groups.get(k) ?? []), x.monthly_amount]);
  }
  const median = (a: number[]) => {
    const b = [...a].sort((m, n) => m - n);
    return b[Math.floor(b.length / 2)] ?? 0;
  };
  const odd = (x: Salary) => {
    const g = groups.get(`${x.role_key}|${x.country}|${x.currency}`) ?? [];
    if (g.length < 3) return false;
    const m = median(g);
    return x.monthly_amount > m * 3 || x.monthly_amount < m / 3;
  };

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-xl font-black">Shared interview questions</h1>
        <p className="mt-1 text-sm text-ink-soft">Shown on company pages without names. Hide anything rude, private (names, contacts) or made up.</p>
        {questions.length ? (
          <ul className="mt-4 space-y-3">
            {questions.map((r) => (
              <li key={r.id} className={`rounded-2xl border border-line bg-surface p-4 text-sm ${r.hidden ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-black">
                    {r.organisation_name} · {r.role_title}
                    {r.hidden ? <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs">Hidden</span> : null}
                  </p>
                  <HideQuestions id={r.id} hidden={r.hidden} />
                </div>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {r.questions.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-ink-soft">{relativeDate(r.created_at)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-soft">Nothing shared yet.</p>
        )}
      </section>

      <section>
        <h2 className="text-xl font-black">Shared salaries</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Members only ever see ranges. Flagged figures are far above or below others in the same role: remove them if they look fake.
        </p>
        {salaries.length ? (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-ink-soft">
                <tr>
                  <th className="p-3">Role</th>
                  <th className="p-3">Where</th>
                  <th className="p-3">A month</th>
                  <th className="p-3">When</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {salaries.map((x) => (
                  <tr key={x.id} className={odd(x) ? "bg-warning-50" : ""}>
                    <td className="p-3 font-bold">
                      {x.role_title}
                      {odd(x) ? <span className="ml-2 text-xs font-black text-warning-900">Check</span> : null}
                    </td>
                    <td className="p-3">{[x.city, x.country].filter(Boolean).join(", ")}</td>
                    <td className="p-3">
                      {x.currency} {x.monthly_amount.toLocaleString("en")}
                    </td>
                    <td className="p-3 text-ink-soft">{relativeDate(x.created_at)}</td>
                    <td className="p-3 text-right">
                      <RemoveSalary id={x.id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-sm text-ink-soft">Nothing shared yet.</p>
        )}
      </section>
    </div>
  );
}
