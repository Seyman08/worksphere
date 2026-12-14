export type ProfileCompletionInput = {
  fullName: string | null;
  headline: string | null;
  summary: string | null;
  country: string | null;
  preferredTitles: string[];
  skillsCount: number;
  experienceCount: number;
  educationCount: number;
  hasCv: boolean;
};

type Check = { key: string; label: string; weight: number; done: (p: ProfileCompletionInput) => boolean };

const CHECKS: Check[] = [
  { key: "name", label: "Add your name", weight: 10, done: (p) => Boolean(p.fullName?.trim()) },
  { key: "headline", label: "Write a headline", weight: 10, done: (p) => Boolean(p.headline?.trim()) },
  { key: "summary", label: "Write a professional summary", weight: 15, done: (p) => (p.summary?.trim().length ?? 0) >= 50 },
  { key: "location", label: "Add your country", weight: 5, done: (p) => Boolean(p.country) },
  { key: "titles", label: "Choose roles you're interested in", weight: 10, done: (p) => p.preferredTitles.length > 0 },
  { key: "skills", label: "Add at least 5 skills", weight: 15, done: (p) => p.skillsCount >= 5 },
  { key: "experience", label: "Add your work experience", weight: 15, done: (p) => p.experienceCount > 0 },
  { key: "education", label: "Add your education", weight: 10, done: (p) => p.educationCount > 0 },
  { key: "cv", label: "Upload a CV", weight: 10, done: (p) => p.hasCv },
];

export function profileCompletion(p: ProfileCompletionInput) {
  const total = CHECKS.reduce((s, c) => s + c.weight, 0);
  const earned = CHECKS.filter((c) => c.done(p)).reduce((s, c) => s + c.weight, 0);
  return {
    percent: Math.round((earned / total) * 100),
    missing: CHECKS.filter((c) => !c.done(p)).map(({ key, label }) => ({ key, label })),
  };
}
