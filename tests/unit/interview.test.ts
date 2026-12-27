import { describe, expect, it } from "vitest";
import { pairUp } from "@/lib/interview";

describe("pairing a mock interview into questions and answers", () => {
  it("pairs each question with the answer after it, using the bare question", () => {
    const qa = pairUp([
      { role: "interviewer", text: "Hi Ada, thanks for joining. Let's begin. Why this role?", ask: "Why this role?" },
      { role: "candidate", text: "I love fintech." },
      { role: "interviewer", text: "Thanks. What did you build at Kuda?", ask: "What did you build at Kuda?" },
      { role: "candidate", text: "The onboarding flow." },
      { role: "interviewer", text: "That's all my questions." },
    ]);
    expect(qa).toEqual([
      { question: "Why this role?", answer: "I love fintech." },
      { question: "What did you build at Kuda?", answer: "The onboarding flow." },
    ]);
  });
});

describe("talking like people do", () => {
  it("folds a correction into the earlier answer, even after the interviewer moved on", () => {
    const qa = pairUp([
      { role: "interviewer", text: "Why this role?", ask: "Why this role?" },
      { role: "candidate", text: "I have five years in marketing." },
      { role: "interviewer", text: "Thanks. What's your biggest win?", ask: "What's your biggest win?" },
      { role: "candidate", text: "Sorry, I meant three years, not five.", amends: true },
      { role: "interviewer", text: "Got it. So, what's your biggest win?", ask: "What's your biggest win?" },
      { role: "candidate", text: "Growing a salon's TikTok." },
    ]);
    expect(qa).toEqual([
      { question: "Why this role?", answer: "I have five years in marketing. Sorry, I meant three years, not five." },
      { question: "What's your biggest win?", answer: "Growing a salon's TikTok." },
    ]);
  });

  it("doesn't count 'can you repeat that?' as an answer", () => {
    const qa = pairUp([
      { role: "interviewer", text: "Tell me about a time you failed.", ask: "Tell me about a time you failed." },
      { role: "candidate", text: "Sorry, can you say that again?", aside: true },
      { role: "interviewer", text: "Of course: a time something didn't go to plan.", ask: "Tell me about a time you failed." },
      { role: "candidate", text: "A launch I rushed." },
    ]);
    expect(qa).toEqual([{ question: "Tell me about a time you failed.", answer: "A launch I rushed." }]);
  });
});
