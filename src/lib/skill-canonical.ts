import { SKILL_CATALOGUE } from "./skills-catalogue";
import { normaliseSkillName } from "./validation/profile";

/** Common spellings in listings, tags and user entries, mapped to catalogue names. */
const SYNONYMS: Record<string, string> = {
  wordpress: "WordPress development", "wordpress developer": "WordPress development", wp: "WordPress development",
  shopify: "Shopify", "react native": "React Native", php: "PHP", woocommerce: "WooCommerce",
  js: "JavaScript", javascript: "JavaScript", ts: "TypeScript", reactjs: "React", "react.js": "React", nextjs: "Next.js",
  vue: "Vue.js", vuejs: "Vue.js", node: "Node.js", nodejs: "Node.js", golang: "Go", postgres: "PostgreSQL",
  postgresql: "PostgreSQL", k8s: "Kubernetes", aws: "AWS", gcp: "Google Cloud", azure: "Microsoft Azure",
  "c sharp": "C#", csharp: "C#", cpp: "C++", dotnet: ".NET", ror: "Ruby on Rails", rails: "Ruby on Rails",
  ml: "Machine learning", ai: "Machine learning", nlp: "Natural language processing", seo: "Search engine optimisation (SEO)",
  sem: "Search engine marketing (SEM)", ppc: "Pay-per-click advertising", ux: "UX design", ui: "UI design",
  "ui/ux": "UX design", figma: "Figma", excel: "Microsoft Excel", "power bi": "Power BI", powerbi: "Power BI",
  "customer support": "Customer service", support: "Customer service", copywriter: "Copywriting", devops: "CI/CD",
  sql: "SQL", saas: "B2B sales", crm: "CRM management", "social media": "Social media marketing", marketing: "Digital marketing",
  sales: "Sales", design: "Graphic design", "project manager": "Project management", "product manager": "Product management",
  accounting: "Accounting", finance: "Financial analysis", hr: "Human resources", recruiting: "Recruitment",
};


const byNormalised = new Map(SKILL_CATALOGUE.map((s) => [normaliseSkillName(s.name), s.name]));

/** Catalogue name for a skill, or null if it isn't one we recognise. */
export function canonicalSkill(name: string): string | null {
  const n = normaliseSkillName(name);
  return byNormalised.get(n) ?? SYNONYMS[n] ?? null;
}

/** Comparison key: the canonical name when known, otherwise the cleaned name. */
export function skillKey(name: string): string {
  return (canonicalSkill(name) ?? name).trim().toLowerCase();
}
