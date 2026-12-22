/**
 * Decides from a job's own page whether it's still open.
 *
 * "closed" only on clear signs (page gone, a closing date in the past, or the
 * page saying so), because a closed listing is taken off Worksphere.
 * Anything doubtful (blocked, error, sign-in wall) is "unknown": it's left
 * alone and checked again later.
 */
export type Liveness = { result: "open" | "closed" | "unknown"; reason: string };

const CLOSED_TEXT: RegExp[] = [
  /\bno longer (?:available|accepting (?:applications|candidates)|accepting|active|open|being advertised|listed|live)\b/i,
  /\b(?:this|the) (?:job|position|role|vacancy|posting|listing|advert|ad|opportunity|requisition)(?: (?:posting|listing|advert|ad))? (?:has|is|was) (?:now )?(?:been )?(?:closed|filled|expired|removed|deleted|taken down|archived|withdrawn)\b/i,
  /\b(?:job|position|vacancy|posting|listing|advert) (?:has )?expired\b/i,
  /\bapplications (?:are|have) (?:now )?closed\b/i,
  /\bno longer (?:hiring|recruiting) for this\b/i,
  /\b(?:position|role|vacancy) (?:has been )?filled\b/i,
  /\bthis (?:job|vacancy|position|role) is (?:now )?closed\b/i,
  /\b(?:job|posting|vacancy|listing) (?:was )?not found\b/i,
  /\bthe job you(?:'re| are) looking for (?:is|was|has|could not|can't|cannot)\b/i,
  /\bpage (?:you(?:'re| are) looking for )?(?:was )?not found\b/i,
  /\bwe couldn'?t find (?:that|this|the) (?:job|position|page)\b/i,
];

// Pages that block automated visits: we can't tell, so don't judge.
const BLOCKED_TEXT = /\b(?:just a moment|verify you are (?:a )?human|are you a robot|captcha|access denied|enable javascript and cookies|attention required)\b/i;

/** Visible words only: scripts, styles and tags removed. */
export function pageText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&#39;|&apos;|&rsquo;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .slice(0, 200_000);
}

/** Latest "validThrough" date in the page's job data, if it gives one. */
export function validThrough(html: string): Date | null {
  const dates = [...html.matchAll(/"validThrough"\s*:\s*"([^"]{8,40})"/g)].map((m) => new Date(m[1]!)).filter((d) => !Number.isNaN(d.getTime()));
  if (!dates.length) return null;
  return new Date(Math.max(...dates.map((d) => d.getTime())));
}

const GENERIC_PATH = /^\/?(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:jobs?|careers?|vacancies|search|positions|opportunities|openings)?\/?$/i;

export function classifyPage(input: {
  status: number;
  originalUrl: string;
  finalUrl: string;
  html: string;
  now?: Date;
}): Liveness {
  const { status, html } = input;
  if (status === 404 || status === 410) return { result: "closed", reason: `The page is gone (${status})` };
  if (status === 401 || status === 403 || status === 429 || status >= 500 || status === 0) return { result: "unknown", reason: `The site didn't let us check (${status || "no answer"})` };
  if (status < 200 || status >= 300) return { result: "unknown", reason: `Unexpected answer (${status})` };

  const text = pageText(html);
  if (BLOCKED_TEXT.test(text) && text.length < 3000) return { result: "unknown", reason: "The site blocks automatic checks" };

  const until = validThrough(html);
  const now = input.now ?? new Date();
  if (until && until.getTime() < now.getTime() - 86_400_000) return { result: "closed", reason: `Closing date passed (${until.toISOString().slice(0, 10)})` };

  const hit = CLOSED_TEXT.find((re) => re.test(text));
  if (hit) return { result: "closed", reason: `The page says: "${text.match(hit)![0]}"` };

  // Sent from a specific job to a general jobs page or home page: the job's gone.
  try {
    const from = new URL(input.originalUrl);
    const to = new URL(input.finalUrl);
    const deep = from.pathname.replace(/\/+$/, "").split("/").filter(Boolean).length >= 2 || /\d{3,}/.test(from.pathname + from.search);
    if (deep && to.host.replace(/^www\./, "") === from.host.replace(/^www\./, "") && GENERIC_PATH.test(to.pathname) && !to.search) {
      return { result: "closed", reason: "The link now goes to a general jobs page" };
    }
  } catch {
    /* ignore odd URLs */
  }

  return { result: "open", reason: until ? "Still listed, closing date ahead" : "Still listed" };
}
