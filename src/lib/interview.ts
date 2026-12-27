/** One line of a practice interview. `ask` is the question itself, without the greeting or reaction before it. */
export type InterviewTurn = { role: "interviewer" | "candidate"; text: string; ask?: string };

/** Each interviewer question with the answer that came after it. */
export function pairUp(transcript: InterviewTurn[]): { question: string; answer: string }[] {
  const out: { question: string; answer: string }[] = [];
  for (let i = 0; i < transcript.length; i++) {
    const t = transcript[i]!;
    const n = transcript[i + 1];
    if (t.role === "interviewer" && n?.role === "candidate") out.push({ question: t.ask ?? t.text, answer: n.text });
  }
  return out;
}
