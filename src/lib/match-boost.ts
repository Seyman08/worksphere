import { scoreMatch, type MatchOpportunity, type MatchProfile } from "./matching";
import { skillKey } from "./skill-canonical";

export type MatchBoost = {
  score: number | null;
  /** The score if they really have every missing skill and want this role. */
  best: number | null;
  missingSkills: string[];
  /** A cleaned-up version of the job title, when it isn't one of their target roles. */
  roleToAdd: string | null;
  /** Parts of the score left out because the profile doesn't say (years, pay…). */
  profileGaps: { key: string; label: string; detail: string }[];
  /** Parts that depend on the job itself, so a CV can't change them. */
  jobLimits: { key: string; label: string; detail: string }[];
};

/** "(PH) Web Developer (WordPress) - Remote | Acme" becomes "Web Developer". */
export function cleanRoleTitle(title: string): string {
  const t = title
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .split(/\s[-–—|:]\s|\s\/\s|,/)[0]!
    .replace(/\s+/g, " ")
    .trim();
  return (t || title).slice(0, 100);
}

/** What would raise this match, honestly: skills they may have and the role itself. */
export function matchBoost(profile: MatchProfile, opp: MatchOpportunity): MatchBoost {
  const now = scoreMatch(profile, opp);
  const mine = new Set(profile.skills.map(skillKey));
  const missingSkills = [...new Map(opp.skills.filter((s) => !mine.has(skillKey(s))).map((s) => [skillKey(s), s] as const)).values()];
  const title = now.factors.find((f) => f.key === "title");
  const roleToAdd = title && title.status !== "match" ? cleanRoleTitle(opp.title) : null;
  const best = scoreMatch(
    { ...profile, skills: [...profile.skills, ...missingSkills], preferredTitles: roleToAdd ? [...profile.preferredTitles, roleToAdd] : profile.preferredTitles },
    opp,
  );
  const pick = (f: { key: string; label: string; detail: string }) => ({ key: f.key, label: f.label, detail: f.detail });
  return {
    score: now.score,
    best: best.score,
    missingSkills,
    roleToAdd,
    profileGaps: now.factors.filter((f) => f.status === "unknown" && /^(Add|Set)\b/.test(f.detail)).map(pick),
    jobLimits: best.factors.filter((f) => (f.status === "mismatch" || f.status === "partial") && f.key !== "skills" && f.key !== "title").map(pick),
  };
}
