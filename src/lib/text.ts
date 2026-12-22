/**
 * Text helpers shared by listing import and the pages that show listings.
 * Pure functions: safe on the server and in the browser.
 */
const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", bull: "•", pound: "£", euro: "€", copy: "©",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/**
 * Converts listing HTML to plain text. We store and display text only,
 * so no third-party markup is ever rendered in the app.
 */
export function htmlToText(html: string | null | undefined): string | null {
  if (!html) return null;
  // Some feeds send their HTML encoded once or twice over ("&lt;p&gt;", even
  // mixed with real tags). Keep peeling until no tags are left.
  let s = html;
  for (let pass = 0; pass < 3; pass++) {
    const next = stripTags(decodeEntities(s));
    if (next === s) break;
    s = next;
  }
  s = s
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s.length > 0 ? s.slice(0, 20000) : null;
}

function stripTags(html: string): string {
  return html
    .replace(/<(script|style|iframe|noscript)[\s\S]*?<\/\1>/gi, "")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|section)>/gi, "\n\n")
    .replace(/<\/(ul|ol|tr)>/gi, "\n")
    .replace(/<h[1-6][^>]*>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");
}

/** Cleans a stored description that still has HTML in it (older imports). */
export function cleanDescription(text: string | null | undefined): string | null {
  if (!text) return null;
  return /<\/?[a-z][^>]*>|&lt;\/?[a-z]/i.test(text) ? htmlToText(text) : text;
}
