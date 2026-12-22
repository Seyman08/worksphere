import { canonicalSkill } from "@/lib/skill-canonical";
import { rolesFromHeadline } from "@/lib/matching";
import { extractSkills } from "@/server/ingestion/skills";

/**
 * Reads a CV's text into profile fields, by rules only (no AI): sections by
 * their headings, jobs by their date ranges, education by degree and school
 * words, skills from the skills section and known skills anywhere in the CV.
 * Everything comes back as a suggestion for the person to check.
 */

export type CvExperience = {
  job_title: string;
  organisation: string;
  start_date: string; // yyyy-mm-01
  end_date: string | null;
  is_current: boolean;
  location_text: string | null;
  responsibilities: string | null;
};
export type CvEducation = { institution: string; qualification: string; field_of_study: string | null; completion_date: string | null; is_current: boolean };
export type CvProfile = {
  headline: string | null;
  summary: string | null;
  preferred_titles: string[];
  skills: string[];
  experiences: CvExperience[];
  educations: CvEducation[];
  years_experience: number | null;
};

type SectionKey = "experience" | "education" | "skills" | "summary" | "other";
const HEADINGS: [SectionKey, RegExp][] = [
  ["experience", /^(?:work\s+|professional\s+|relevant\s+|employment\s+|career\s+)?(?:experience|employment(?:\s+history)?|work\s+history|career\s+history)\b/i],
  ["education", /^(?:education|academic\s+(?:background|qualifications|history)|qualifications|education\s*(?:&|and)\s*training)\b/i],
  ["skills", /^(?:(?:key|technical|core|professional)\s+)?(?:skills|competencies|expertise|tools(?:\s*(?:&|and)\s*technologies)?|tech(?:nical)?\s+stack)\b/i],
  ["summary", /^(?:(?:professional|personal|career)\s+)?(?:summary|profile|about(?:\s+me)?|objective|personal\s+statement)\b/i],
  ["other", /^(?:certifications?|certificates|projects|portfolio|awards|achievements|interests|hobbies|languages|references|volunteer(?:ing)?|publications|referees)\b/i],
];
type Section = SectionKey | "top";

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MON = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE = `(?:${MON}\\.?\\s+\\d{4}|\\d{1,2}[/.-]\\d{4}|\\d{4})`;
const RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to|until)\\s*(${DATE}|present|current|now|date|ongoing)`, "i");
const DEGREE = /\b(ph\.?\s?d|doctorate|m\.?sc|m\.?a\b|mba|m\.?eng|master'?s?|b\.?sc|b\.?a\b|b\.?eng|b\.?tech|b\.?ed|ll\.?b|bachelor'?s?|hnd|ond|nd\b|diploma|certificate|a[\s-]?levels?|gcses?|waec|neco|ssce|btec|foundation\s+degree|degree)\b/i;
const SCHOOL = /\b(university|college|polytechnic|institute|school|academy|universit[éy])\b/i;
const BULLET = /^[•●▪◦\-–*·]\s*/;

function toDate(s: string | undefined | null): { iso: string; year: number; month: number } | null {
  if (!s) return null;
  const t = s.trim().toLowerCase();
  let m = t.match(/^([a-z]+)\.?\s+(\d{4})$/);
  if (m) {
    const mo = MONTHS[m[1]!.slice(0, 4) === "sept" ? "sept" : m[1]!.slice(0, 3)];
    if (mo) return { iso: `${m[2]}-${String(mo).padStart(2, "0")}-01`, year: Number(m[2]), month: mo };
  }
  m = t.match(/^(\d{1,2})[/.-](\d{4})$/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return { iso: `${m[2]}-${m[1]!.padStart(2, "0")}-01`, year: Number(m[2]), month: Number(m[1]) };
  m = t.match(/^(\d{4})$/);
  if (m) return { iso: `${m[1]}-01-01`, year: Number(m[1]), month: 1 };
  return null;
}

const clean = (s: string) => s.replace(BULLET, "").replace(/\s+/g, " ").trim();
const ROLEISH = /\b(developer|engineer|designer|manager|analyst|consultant|specialist|writer|marketer|strategist|assistant|officer|coordinator|administrator|accountant|nurse|teacher|recruiter|architect|editor|producer|photographer|videographer|artist|scientist|technician|executive|lead|director|agent|advisor|adviser|tester|programmer|intern|associate|representative|supervisor|attendant|waiter|waitress|barista|bartender|cashier|steward|creator|freelancer|founder|owner|volunteer)s?\b/i;

/** Splits "Title at Company", "Company | Title", "Title, Company, City" into its parts. */
function titleAndOrg(text: string): { title: string; org: string; place: string | null } {
  const parts = text.split(/\s+(?:at|@)\s+|\s+[|—–]\s+|\s+-\s+|,\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 1) return { title: parts[0]!, org: "", place: null };
  const ti = parts.findIndex((p) => ROLEISH.test(p));
  const title = ti >= 0 ? parts[ti]! : parts[0]!;
  const rest = parts.filter((_, i) => i !== (ti >= 0 ? ti : 0));
  return { title, org: rest[0] ?? "", place: rest[1] ?? null };
}

export function parseCvText(raw: string): CvProfile {
  const lines = raw.replace(/\r/g, "").split("\n").map((l) => l.replace(/\t/g, " ").trimEnd());
  const sections: Record<Section, string[]> = { top: [], experience: [], education: [], skills: [], summary: [], other: [] };
  let current: Section = "top";
  for (const line of lines) {
    const t = clean(line).replace(/[:：]$/, "");
    if (!t) {
      sections[current].push("");
      continue;
    }
    const hit = t.length <= 50 ? HEADINGS.find(([, re]) => re.test(t) && t.split(" ").length <= 5) : undefined;
    if (hit) {
      current = hit[0];
      const after = clean(line).replace(hit[1], "").replace(/^[:：\s]+/, "");
      if (after && current !== "experience" && current !== "education") sections[current].push(after);
      continue;
    }
    sections[current].push(line.trim());
  }

  // Headline: a role line near the top (name is usually the first line).
  const top = sections.top.map(clean).filter(Boolean).slice(0, 8);
  const headlineLine = top.slice(0, 6).find((l) => l.length <= 120 && !/@|\d{5,}|https?:|www\./i.test(l) && ROLEISH.test(l)) ?? null;
  const headline = headlineLine ? headlineLine.slice(0, 200) : null;

  const summarySrc = sections.summary.length ? sections.summary : [];
  const summary = summarySrc.map(clean).filter(Boolean).join(" ").slice(0, 1500) || null;

  // Jobs: each date range starts a job; the title/company is on that line or the lines just above.
  const experiences: CvExperience[] = [];
  const exp = sections.experience;
  for (let i = 0; i < exp.length; i++) {
    const line = exp[i]!;
    const m = line.match(RANGE);
    if (!m) continue;
    const start = toDate(m[1]);
    if (!start) continue;
    const endRaw = m[2]!.toLowerCase();
    const isCurrent = /present|current|now|date|ongoing/.test(endRaw);
    const end = isCurrent ? null : toDate(m[2]);
    let head = clean(line.replace(m[0], "").replace(/[()|,–—-]+\s*$/, "").replace(/^\s*[()|,–—-]+/, ""));
    let j = i - 1;
    const above: string[] = [];
    while (j >= 0 && above.length < 2 && exp[j]!.trim() && !RANGE.test(exp[j]!) && !BULLET.test(exp[j]!.trim())) above.unshift(clean(exp[j--]!));
    if (!head && above.length) head = above.join(" | ");
    else if (above.length) head = `${above.join(" | ")} | ${head}`;
    if (!head) continue;
    const { title, org, place } = titleAndOrg(head);
    const duties: string[] = [];
    for (let k = i + 1; k < exp.length; k++) {
      const l = exp[k]!;
      if (RANGE.test(l)) break;
      // Stop at the next job's title lines (non-bullet lines just before a date line).
      const next = exp.slice(k, k + 3).some((x) => RANGE.test(x));
      if (next && !BULLET.test(l.trim()) && l.trim()) break;
      if (l.trim()) duties.push(clean(l));
    }
    experiences.push({
      job_title: title.slice(0, 200),
      organisation: (org || "Not stated").slice(0, 200),
      start_date: start.iso,
      end_date: end && end.iso >= start.iso ? end.iso : null,
      is_current: isCurrent,
      location_text: place ? place.slice(0, 200) : null,
      responsibilities: duties.join("\n").slice(0, 4000) || null,
    });
  }

  // Education: degree words, with the school on the same or a nearby line.
  const educations: CvEducation[] = [];
  const edu = sections.education.map(clean);
  for (let i = 0; i < edu.length; i++) {
    const l = edu[i]!;
    if (!l || !DEGREE.test(l)) continue;
    const near = [edu[i - 1], l, edu[i + 1]].filter((x): x is string => Boolean(x));
    const school = near.find((x) => SCHOOL.test(x)) ?? "";
    const years = near.join(" ").match(/\b(19|20)\d{2}\b/g) ?? [];
    const ongoing = /present|current|expected|ongoing|in progress/i.test(near.join(" "));
    const qual = l.replace(RANGE, "").replace(/\b(19|20)\d{2}\b/g, "").replace(/[|,–—-]+\s*$/, "").trim();
    const field = qual.match(/\b(?:in|of)\s+([A-Z][A-Za-z&,' ]{2,80})/)?.[1]?.trim() ?? null;
    let qualification = (school && qual.includes(school) ? qual.replace(school, "") : qual).replace(/[|,–—-]+\s*$/, "").replace(/^\s*[|,–—-]+/, "").trim();
    if (!qualification) qualification = l;
    if (educations.some((e) => e.qualification === qualification)) continue;
    const last = years.length ? Number(years[years.length - 1]) : null;
    educations.push({
      institution: (school.replace(RANGE, "").replace(/\b(19|20)\d{2}\b/g, "").replace(DEGREE, "").replace(/^[\s,|–—-]+|[\s,|–—()-]+$/g, "") || "Not stated").slice(0, 200),
      qualification: qualification.slice(0, 200),
      field_of_study: field ? field.slice(0, 200) : null,
      completion_date: last && !ongoing ? `${last}-07-01` : null,
      is_current: ongoing,
    });
  }

  // Skills: listed ones, plus known skills mentioned anywhere.
  const listed = sections.skills
    .join("\n")
    .split(/[,•●▪◦|;\n/]+|\s{2,}|\s-\s/)
    .map((s) => s.replace(/^[A-Za-z &]{2,30}:\s*/, "").replace(BULLET, "").trim())
    .filter((s) => s.length >= 2 && s.length <= 40 && s.split(" ").length <= 4 && !/^\d+$/.test(s));
  const skills = new Map<string, string>();
  for (const s of listed) {
    const name = canonicalSkill(s) ?? s;
    skills.set(name.toLowerCase(), name);
  }
  for (const s of extractSkills("", raw.slice(0, 20000))) skills.set(s.toLowerCase(), s);

  // Target roles: the headline's roles, else the most recent job title.
  const roles = rolesFromHeadline(headline);
  const latest = [...experiences].sort((a, b) => (b.is_current ? 1 : 0) - (a.is_current ? 1 : 0) || b.start_date.localeCompare(a.start_date))[0];
  if (!roles.length && latest) roles.push(latest.job_title);

  return {
    headline,
    summary,
    preferred_titles: [...new Set(roles)].slice(0, 5),
    skills: [...skills.values()].slice(0, 40),
    experiences: experiences.slice(0, 15),
    educations: educations.slice(0, 8),
    years_experience: yearsOf(experiences),
  };
}

/** Total time in work, counting overlapping jobs once. */
export function yearsOf(jobs: Pick<CvExperience, "start_date" | "end_date" | "is_current">[], now = new Date()): number | null {
  const spans = jobs
    .map((j) => [Date.parse(j.start_date), j.end_date ? Date.parse(j.end_date) : j.is_current ? now.getTime() : Date.parse(j.start_date) + 31_536_000_000 / 2] as const)
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b >= a)
    .sort((x, y) => x[0] - y[0]);
  if (!spans.length) return null;
  let total = 0;
  let [s, e] = spans[0]!;
  for (const [a, b] of spans.slice(1)) {
    if (a <= e) e = Math.max(e, b);
    else {
      total += e - s;
      [s, e] = [a, b];
    }
  }
  total += e - s;
  return Math.min(70, Math.round((total / 31_557_600_000) * 2) / 2);
}
