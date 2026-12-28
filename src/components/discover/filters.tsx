import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { COUNTRIES } from "@/lib/countries";
import {
  CATEGORY_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  LEVEL_LABELS,
  POSTED_WITHIN,
  type DiscoverParams,
} from "@/lib/discovery-params";

const CURRENCIES = ["GBP", "USD", "EUR", "NGN", "CAD", "AUD", "INR", "ZAR", "KES", "GHS", "AED"];
const selectClass = "h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm";
const inputClass = "h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm";

function Checks({ name, options, selected }: { name: string; options: Record<string, string>; selected: string[] }) {
  return (
    <div className="space-y-1">
      {Object.entries(options).map(([value, label]) => (
        <label key={value} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name={name} value={value} defaultChecked={selected.includes(value)} className="size-4 accent-brand-600" />
          {label}
        </label>
      ))}
    </div>
  );
}

function Group({ title, children, open = true }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-b border-line py-3 last:border-0">
      <summary className="cursor-pointer list-none text-sm font-semibold [&::-webkit-details-marker]:hidden">{title}</summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

/**
 * Plain GET form: filters live in the URL, so results are shareable,
 * bookmarkable and work without JavaScript.
 */
export function DiscoverFilters({ params, sources }: { params: DiscoverParams; sources: { key: string; name: string }[] }) {
  return (
    <form method="get" action="/discover" className="rounded-xl border border-line bg-surface px-4 py-1">
      {params.q ? <input type="hidden" name="q" value={params.q} /> : null}
      {params.sort ? <input type="hidden" name="sort" value={params.sort} /> : null}

      <Group title="Opportunity type">
        <Checks name="type" options={CATEGORY_LABELS} selected={params.type} />
      </Group>
      <Group title="Way of working">
        <Checks name="work" options={{ remote: "Remote", hybrid: "Hybrid", on_site: "On-site" }} selected={params.work} />
      </Group>
      <Group title="Location">
        <label className="sr-only" htmlFor="f-country">
          Country
        </label>
        <select id="f-country" name="country" defaultValue={params.country ?? ""} className={selectClass}>
          <option value="">Any country</option>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </Group>
      <Group title="Date posted">
        <select name="posted" aria-label="Date posted" defaultValue={params.posted?.toString() ?? ""} className={selectClass}>
          <option value="">Last 3 weeks</option>
          {Object.entries(POSTED_WITHIN).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Group>
      <Group title="Pay" open={Boolean(params.minSalary || params.minBudget)}>
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_88px] gap-2">
            <input name="minSalary" type="number" min={0} inputMode="numeric" placeholder="Min yearly salary" aria-label="Minimum yearly salary" defaultValue={params.minSalary ?? ""} className={inputClass} />
            <select name="currency" aria-label="Salary currency" defaultValue={params.currency ?? "GBP"} className={selectClass}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <p className="text-xs text-ink-faint">Only listings that state pay in this currency. Hourly and monthly pay is converted to yearly.</p>
          <input name="minBudget" type="number" min={0} inputMode="numeric" placeholder="Min project budget" aria-label="Minimum project budget" defaultValue={params.minBudget ?? ""} className={inputClass} />
        </div>
      </Group>
      <Group title="Employment type" open={params.etype.length > 0}>
        <Checks name="etype" options={EMPLOYMENT_TYPE_LABELS} selected={params.etype} />
      </Group>
      <Group title="Experience level" open={params.level.length > 0}>
        <Checks name="level" options={LEVEL_LABELS} selected={params.level} />
      </Group>
      <Group title="More" open={params.sponsorship || params.deadline}>
        <div className="space-y-1">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="sponsorship" value="1" defaultChecked={params.sponsorship} className="size-4 accent-brand-600" />
            Says visa sponsorship is available
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="deadline" value="1" defaultChecked={params.deadline} className="size-4 accent-brand-600" />
            Has an application deadline
          </label>
        </div>
      </Group>
      <Group title="Source" open={params.source.length > 0}>
        <Checks name="source" options={Object.fromEntries(sources.map((s) => [s.key, s.name]))} selected={params.source} />
      </Group>

      <div className="flex gap-2 py-3">
        <button type="submit" className={buttonVariants({ size: "sm" })}>
          Apply filters
        </button>
        <Link href={params.q ? `/discover?q=${encodeURIComponent(params.q)}` : "/discover"} className={buttonVariants({ size: "sm", variant: "ghost" })}>
          Clear
        </Link>
      </div>
    </form>
  );
}
