/**
 * Deterministic checks on AI output. The model is told not to invent facts;
 * these checks don't take its word for it.
 */

/** Numbers as written ("40%", "£2,400", "3x", "2019"), normalised for comparison. */
export function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const n = m[0].replace(/,/g, "").replace(/\.0+$/, "");
    if (n.length) out.add(n);
  }
  return out;
}

/** Numbers that appear in `output` but nowhere in the trusted `source` text. */
export function unsupportedNumbers(output: string, source: string): string[] {
  const known = numbersIn(source);
  return [...numbersIn(output)].filter((n) => !known.has(n) && !/^[1-9]$/.test(n)); // single digits are usually counts/ordinals
}

const norm = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** True when `quote` really appears in `text` (ignoring case and spacing). */
export function quoteAppearsIn(quote: string, text: string): boolean {
  const q = norm(quote);
  return q.length >= 3 && norm(text).includes(q);
}

export type Warning = { kind: "unsupported_number" | "dropped_reference" | "dropped_quote"; detail: string };

/** Keeps only ids from the allowed set, recording any that were dropped. */
export function keepKnownIds(ids: unknown, allowed: Set<string>, label: string, warnings: Warning[]): string[] {
  const list = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
  const kept = [...new Set(list.filter((id) => allowed.has(id)))];
  if (kept.length < list.length) warnings.push({ kind: "dropped_reference", detail: `Ignored ${list.length - kept.length} ${label} reference(s) that aren't on your profile.` });
  return kept;
}
