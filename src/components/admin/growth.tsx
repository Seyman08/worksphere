/** Growth charts for the Admin overview. */
export type Growth = {
  users: number;
  onboarded: number;
  with_cv: number;
  saved_a_job: number;
  applied: number;
  used_ai: number;
  active_today: number;
  active_7d: number;
  active_30d: number;
  returned: number;
  joined_over_a_day_ago: number;
  applications: number;
  apply_clicks_7d: number;
  invited: number;
  signups_by_day: { day: string; n: number }[];
};

export const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");

/** Sign-up to application, one bar per step, each as a share of everyone who signed up. */
export function Funnel({ g }: { g: Growth }) {
  const steps: [string, number][] = [
    ["Signed up", g.users],
    ["Finished setup", g.onboarded],
    ["Uploaded a CV", g.with_cv],
    ["Saved a job", g.saved_a_job],
    ["Used AI (CV, letter, prep)", g.used_ai],
    ["Tracked an application", g.applied],
  ];
  return (
    <ol className="space-y-2.5">
      {steps.map(([label, n]) => (
        <li key={label}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="font-bold">{label}</span>
            <span className="tabular-nums text-ink-soft">
              {n} · {pct(n, g.users)}
            </span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-brand-50">
            <div className="h-full rounded-full bg-brand-600" style={{ width: g.users ? `${Math.max(2, (n / g.users) * 100)}%` : 0 }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Sign-ups per day for the last 14 days (Lagos time). */
export function SignupBars({ days }: { days: Growth["signups_by_day"] }) {
  const max = Math.max(1, ...days.map((d) => d.n));
  const total = days.reduce((a, d) => a + d.n, 0);
  return (
    <figure>
      <div className="flex h-28 items-end gap-1" role="img" aria-label={`${total} sign-ups in the last 14 days`}>
        {days.map((d) => (
          <div key={d.day} className="flex flex-1 flex-col items-center justify-end gap-1" title={`${d.day}: ${d.n}`}>
            <span className="text-[10px] font-bold tabular-nums text-ink-soft">{d.n || ""}</span>
            <div className="w-full rounded-t bg-brand-600" style={{ height: `${(d.n / max) * 80}px`, minHeight: d.n ? 3 : 1, opacity: d.n ? 1 : 0.25 }} />
          </div>
        ))}
      </div>
      <figcaption className="mt-2 flex justify-between text-xs text-ink-soft">
        <span>{days[0]?.day.slice(5)}</span>
        <span>{total} in 14 days</span>
        <span>today</span>
      </figcaption>
    </figure>
  );
}

