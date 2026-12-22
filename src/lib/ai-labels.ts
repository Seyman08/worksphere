/** Names for each kind of AI draft. Plain data, usable on the server and in the browser. */
export type GenerationKind = "cv_analysis" | "cv_tailoring" | "cover_letter" | "proposal" | "interview_prep";

export const KIND_LABELS: Record<GenerationKind, string> = {
  cv_analysis: "CV analysis",
  cv_tailoring: "Tailored CV",
  cover_letter: "Cover letter",
  proposal: "Proposal",
  interview_prep: "Interview preparation",
};
