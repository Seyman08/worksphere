/**
 * Freelance marketplaces we link out to. Their listings can't be copied into
 * Worksphere (no public feed, and their terms forbid it), so Discover offers a
 * shortcut to each site instead. The browser extension saves projects from them.
 */
export type Marketplace = { key: string; name: string; blurb: string; url: (keyword: string) => string };

const plain = (href: string) => () => href;

export const MARKETPLACES: Marketplace[] = [
  { key: "twine", name: "Twine", blurb: "Creative, marketing and tech projects", url: plain("https://www.twine.net/jobs") },
  {
    key: "upwork",
    name: "Upwork",
    blurb: "The biggest general freelance marketplace",
    url: (k) => (k ? `https://www.upwork.com/nx/search/jobs/?q=${encodeURIComponent(k)}` : "https://www.upwork.com/nx/search/jobs/"),
  },
  { key: "peopleperhour", name: "PeoplePerHour", blurb: "UK-based, good for short projects", url: plain("https://www.peopleperhour.com/freelance-jobs") },
  { key: "freelancer", name: "Freelancer", blurb: "Bid on projects worldwide", url: plain("https://www.freelancer.com/jobs") },
  { key: "contra", name: "Contra", blurb: "Commission-free independent work", url: plain("https://contra.com") },
];

export function marketplaceLinks(keyword: string) {
  const k = keyword.trim().slice(0, 100);
  return MARKETPLACES.map((m) => ({ key: m.key, name: m.name, blurb: m.blurb, href: m.url(k) }));
}
