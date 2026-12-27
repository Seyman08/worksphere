import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ListingContext, ProfileFacts } from "@/server/ai/context";

const generate = vi.fn();
vi.mock("@/server/ai/provider", async (orig) => ({ ...(await orig<typeof import("@/server/ai/provider")>()), generate: (...a: unknown[]) => generate(...a) }));
const { interviewNext } = await import("@/server/ai/generators");

const reply = (obj: unknown) => ({ text: JSON.stringify(obj), provider: "test", model: "m", inputTokens: 1, outputTokens: 1 });
const facts: ProfileFacts = { fullName: "Ada Obi", email: "", phone: null, location: null, headline: null, summary: null, experiences: [], education: [], skills: [], certifications: [], portfolio: [] };
const listing: ListingContext = { title: "Social Media Manager", organisation: "Acme", text: "Run our TikTok." };
const transcript = [
  { role: "interviewer" as const, text: "Tell me about a campaign you ran." },
  { role: "candidate" as const, text: "I ran one for a hair salon and it went well." },
];

beforeEach(() => generate.mockReset());

describe("the AI interviewer's next turn", () => {
  it("reacts and asks a follow-up when it may", async () => {
    generate.mockResolvedValue(reply({ acknowledge: "Thanks for that.", follow_up: "What result did the campaign get?" }));
    const r = await interviewNext(facts, listing, transcript, "Why Acme?", true);
    expect(r).toMatchObject({ acknowledge: "Thanks for that.", followUp: "What result did the campaign get?" });
    expect(generate.mock.calls[0]![0].prompt).toContain("I ran one for a hair salon");
  });

  it("never follows up when it may not, even if the AI tries", async () => {
    generate.mockResolvedValue(reply({ acknowledge: "Okay.", follow_up: "And then?" }));
    const r = await interviewNext(facts, listing, transcript, "Why Acme?", false);
    expect(r.followUp).toBeNull();
  });

  it("tells a request to repeat the question apart from an answer", async () => {
    generate.mockResolvedValue(reply({ intent: "repeat", acknowledge: "Sure: what campaign are you proudest of?", follow_up: "ignored" }));
    const r = await interviewNext(facts, listing, transcript, "Why Acme?", true);
    expect(r).toMatchObject({ intent: "repeat", followUp: null });
  });

  it("copes with a sloppy reply", async () => {
    generate.mockResolvedValue(reply({ acknowledge: 42, follow_up: 7 }));
    const r = await interviewNext(facts, listing, transcript, null, true);
    expect(r).toMatchObject({ intent: "answer", acknowledge: "", followUp: null });
  });
});

describe("practice questions use real ones from the company", () => {
  it("passes members' real questions to the interviewer", async () => {
    const { practiceQuestions } = await import("@/server/ai/generators");
    generate.mockResolvedValue(reply({ questions: [{ question: "Why Acme?", type: "motivation", tip: "" }, { question: "A", type: "role", tip: "" }, { question: "B", type: "role", tip: "" }] }));
    await practiceQuestions(facts, listing, 3, ["Walk me through a TikTok campaign you ran."]);
    const prompt = generate.mock.calls[0]![0].prompt as string;
    expect(prompt).toContain("<real_questions>");
    expect(prompt).toContain("Walk me through a TikTok campaign you ran.");
  });
});
