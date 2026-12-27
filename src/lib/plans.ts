/**
 * What each plan includes, shown on the landing and pricing pages. Keep in
 * step with subscription_plans (limits/features) and packSize in apply-pack.
 * The Free plan has no AI uses once paid plans start (ai_generations_monthly 0).
 */
export const PLANS = [
  {
    key: "free",
    name: "Free",
    blurb: "Everything you need to find open jobs and keep track.",
    features: [
      "Every job checked open",
      "Your best matches every day",
      "Job alerts in the app and by email",
      "See which skills raise your match",
      "Apply Pack: 3 matched jobs a day",
      "Track up to 10 applications",
      "Save up to 20 jobs",
      "Fill your profile from your CV",
    ],
  },
  {
    key: "pro",
    name: "Pro",
    blurb: "For an active search, with AI help for each application.",
    features: [
      "Everything in Free",
      "100 AI uses a month: tailored CV, cover letter, interview prep",
      "Interview coach: practise out loud and get feedback",
      "Apply Pack: 5 matched jobs a day",
      "Track up to 500 applications",
      "5 versions of your CV",
      "Insights on what's working",
    ],
  },
  {
    key: "premium",
    name: "Premium",
    blurb: "For heavy searches and freelancers juggling many clients.",
    features: [
      "Everything in Pro",
      "1,000 AI uses a month",
      "Apply Pack: 10 matched jobs a day",
      "Telegram alerts: new jobs, reminders and employer replies",
      "Connect your inbox: employer replies update your tracker",
      "20 versions of your CV",
      "Track up to 5,000 applications",
    ],
  },
] as const;

export type PlanKey = (typeof PLANS)[number]["key"];
export const planByKey = (key: PlanKey) => PLANS.find((p) => p.key === key)!;
