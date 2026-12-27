/**
 * One line of a practice interview. `ask` is the question itself, without the
 * greeting or reaction before it. A candidate line can be `aside` (asked to
 * repeat the question: not an answer) or `amends` (corrects their last answer).
 */
export type InterviewTurn = { role: "interviewer" | "candidate"; text: string; ask?: string; aside?: boolean; amends?: boolean };

/** Each question with the candidate's answer to it, corrections folded in. */
export function pairUp(transcript: InterviewTurn[]): { question: string; answer: string }[] {
  const out: { question: string; answer: string }[] = [];
  let lastAsk: string | null = null;
  let answeredAsk: string | null = null;
  for (const t of transcript) {
    if (t.role === "interviewer") {
      lastAsk = t.ask ?? t.text;
      continue;
    }
    if (t.aside) continue;
    const prev = out[out.length - 1];
    if (t.amends && prev) {
      prev.answer = `${prev.answer} ${t.text}`.trim();
      continue;
    }
    // A question asked again (after "can you repeat that?") is still one question.
    if (prev && lastAsk === answeredAsk) {
      prev.answer = `${prev.answer} ${t.text}`.trim();
      continue;
    }
    out.push({ question: lastAsk ?? "", answer: t.text });
    answeredAsk = lastAsk;
  }
  return out.filter((x) => x.question);
}
