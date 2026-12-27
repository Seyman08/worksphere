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
