/** Regions for the one-tap location chips, and for mixing lists fairly. */
const AFRICA = "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW".split(" ");
const EUROPE = "AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FR GB GI GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM UA".split(" ");
const ASIA = "AE AF AM AZ BD BH BN BT CN GE HK ID IL IN IQ IR JO JP KG KH KR KW KZ LA LB LK MM MN MO MV MY NP OM PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE".split(" ");
const AMERICAS = "AG AI AR AW BB BM BO BR BS BZ CA CL CO CR CU DM DO EC GD GT GY HN HT JM KN KY LC MX NI PA PE PR PY SR SV TT US UY VC VE".split(" ");

export const REGIONS = {
  ng: { label: "Nigeria", countries: ["NG"] },
  africa: { label: "Africa", countries: AFRICA },
  uk: { label: "UK", countries: ["GB"] },
  europe: { label: "Europe", countries: EUROPE },
  remote: { label: "Remote", countries: null },
  asia: { label: "Asia", countries: ASIA },
  americas: { label: "Americas", countries: AMERICAS },
} as const;
export type RegionKey = keyof typeof REGIONS;
export const REGION_KEYS = Object.keys(REGIONS) as RegionKey[];

export function isRegion(v: unknown): v is RegionKey {
  return typeof v === "string" && v in REGIONS;
}

/** The chip to suggest for someone in this country ("Near you"): their own country if it has a chip, else its region. */
export function regionForCountry(country: string | null | undefined): RegionKey | null {
  const c = country?.toUpperCase();
  if (!c) return null;
  if (c === "NG") return "ng";
  if (c === "GB") return "uk";
  if (AFRICA.includes(c)) return "africa";
  if (EUROPE.includes(c)) return "europe";
  if (ASIA.includes(c)) return "asia";
  if (AMERICAS.includes(c)) return "americas";
  return null;
}

/** Which bucket a job belongs to when mixing a list so every part of the world shows up. */
export function mixBucket(job: { country?: string | null; arrangement?: string | null }): string {
  if (!job.country) return job.arrangement === "remote" ? "remote" : "other";
  return regionForCountry(job.country) ?? "other";
}

/**
 * Takes one job from each part of the world in turn (Nigeria, UK, remote,
 * Europe, Africa…), so one big batch can't fill the screen. Within a bucket the
 * original order is kept, and the same company never appears twice in a row.
 */
export function mixByRegion<T extends { country?: string | null; arrangement?: string | null; organisation_name?: string | null }>(rows: T[]): T[] {
  const order = ["ng", "uk", "remote", "europe", "africa", "americas", "asia", "other"];
  const queues = new Map<string, T[]>(order.map((k) => [k, []]));
  for (const r of rows) queues.get(mixBucket(r))!.push(r);
  const lists = order.map((k) => queues.get(k)!).filter((l) => l.length);
  const out: T[] = [];
  while (out.length < rows.length) {
    for (const list of lists) {
      if (!list.length) continue;
      const last = out[out.length - 1]?.organisation_name;
      const i = list.findIndex((r) => !r.organisation_name || r.organisation_name !== last);
      out.push(...list.splice(i === -1 ? 0 : i, 1));
    }
  }
  return out;
}
