import { afterEach, describe, expect, it, vi } from "vitest";
import { aiConfigs, generate } from "@/server/ai/provider";

vi.mock("server-only", () => ({}));
const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
  vi.unstubAllGlobals();
});
const clear = () => {
  for (const k of ["GROQ_API_KEY", "XAI_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "AI_PROVIDER", "AI_MODEL", "GROQ_MODEL", "XAI_MODEL"]) delete process.env[k];
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("which AI is used", () => {
  it("works out Groq vs Grok from the key, whichever box it's in", () => {
    expect(aiConfigs({ XAI_API_KEY: "gsk_abc" }).map((c) => c.provider)).toEqual(["groq"]);
    expect(aiConfigs({ GROQ_API_KEY: "xai-abc" }).map((c) => c.provider)).toEqual(["xai"]);
    expect(aiConfigs({ GROQ_API_KEY: ' "gsk_q" ' })[0]!.key).toBe("gsk_q");
  });
  it("tries free ones first, and AI_PROVIDER can put one first", () => {
    expect(aiConfigs({ GEMINI_API_KEY: "AQ.x", GROQ_API_KEY: "gsk_x" }).map((c) => c.provider)).toEqual(["groq", "gemini"]);
    expect(aiConfigs({ GEMINI_API_KEY: "AQ.x", GROQ_API_KEY: "gsk_x", AI_PROVIDER: "gemini" }).map((c) => c.provider)).toEqual(["gemini", "groq"]);
  });
});

describe("automatic backup", () => {
  it("moves on when one AI is out of free uses or needs billing", async () => {
    clear();
    process.env.GROQ_API_KEY = "gsk_test";
    process.env.GEMINI_API_KEY = "AQ.test";
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      if (url.includes("groq.com")) return json(429, { error: { message: "Rate limit reached" } });
      return json(200, { candidates: [{ content: { parts: [{ text: "hello from gemini" }] } }] });
    });
    const r = await generate({ system: "s", prompt: "p" });
    expect(r.provider).toBe("gemini");
    expect(calls[0]).toContain("api.groq.com/openai/v1/chat/completions");
  });
  it("finds a current model when the default one has been retired", async () => {
    clear();
    process.env.GROQ_API_KEY = "gsk_test";
    const models: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.endsWith("/models")) return json(200, { data: [{ id: "whisper-large-v3" }, { id: "llama-4-scout" }] });
      const model = JSON.parse(String(init?.body)).model as string;
      models.push(model);
      if (model === "openai/gpt-oss-120b") return json(404, { error: { message: "The model `openai/gpt-oss-120b` does not exist" } });
      return json(200, { choices: [{ message: { content: '{"ok":true}' } }] });
    });
    const r = await generate({ system: "s", prompt: "p", json: true });
    expect(r.model).toBe("llama-4-scout");
    expect(models).toEqual(["openai/gpt-oss-120b", "llama-4-scout"]);
  });
  it("doesn't hide a real mistake in the request", async () => {
    clear();
    process.env.GROQ_API_KEY = "gsk_test";
    process.env.GEMINI_API_KEY = "AQ.test";
    vi.stubGlobal("fetch", async () => json(400, { error: { message: "messages: field required" } }));
    await expect(generate({ system: "s", prompt: "p" })).rejects.toThrow("field required");
  });
});
