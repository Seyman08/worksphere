import { canonicalSkill } from "@/lib/skill-canonical";
import { SKILL_CATALOGUE } from "@/lib/skills-catalogue";

/** Names too ambiguous to find in free text (fine as explicit tags). */
const TEXT_SCAN_EXCLUDED = new Set([
  "go", "r", "c", "swift", "rust", "unity", "later", "buffer", "make (integromat)", "claude", "sage", "oracle", "sales",
  "excel modelling", "statistics", "networking", "security", "linux", "git", "slack", "zoom", "notion", "teaching",
  "cooking", "coaching", "storytelling", "logistics", "banking", "insurance", "compliance", "manufacturing",
  "agriculture", "consulting", "administration", "communication", "creativity", "leadership", "teamwork",
]);

const SCANNABLE = SKILL_CATALOGUE.filter(
  (s) => (s.category === "technical" || s.category === "tool") && !TEXT_SCAN_EXCLUDED.has(s.name.toLowerCase()),
).map((s) => {
  const escaped = s.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Word boundaries that also work for names like C#, C++ and .NET.
  return { name: s.name, re: new RegExp(`(^|[^a-z0-9+#.])${escaped}(?![a-z0-9+#])`, "i") };
});

/** Extra phrases worth finding in free text, mapped to catalogue names. */
const TEXT_ALIASES: { re: RegExp; name: string }[] = [
  { re: /\bwordpress\b/i, name: "WordPress development" },
  { re: /\bshopify\b/i, name: "Shopify" },
  { re: /\bwebflow\b/i, name: "Webflow" },
  { re: /\b(seo|search engine optimi[sz]ation)\b/i, name: "Search engine optimisation (SEO)" },
];

function fromTag(tag: string): string | null {
  return canonicalSkill(tag);
}

/**
 * Skills mentioned by a listing: its tags first, then catalogue skills found
 * in the title and description. Returns catalogue names, at most 25.
 */
export function extractSkills(title: string, description: string | null, tags: string[] = []): string[] {
  const found = new Set<string>();
  for (const tag of tags) {
    const name = fromTag(tag);
    if (name) found.add(name);
  }
  const text = `${title}\n${description ?? ""}`.slice(0, 15000);
  for (const { re, name } of TEXT_ALIASES) if (re.test(text)) found.add(name);
  for (const { name, re } of SCANNABLE) {
    if (found.size >= 25) break;
    if (re.test(text)) found.add(name);
  }
  return [...found].slice(0, 25);
}
