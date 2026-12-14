/**
 * Provider-neutral LLM access. Server-side only: keys never reach the browser.
 * Configure with one key (GEMINI_API_KEY, ANTHROPIC_API_KEY or OPENAI_API_KEY),
 * optionally AI_PROVIDER to choose when several are set, and AI_MODEL.
 */

export type AiRequest = {
  system: string;
  prompt: string;
  /** Ask for a single JSON object back. */
  json?: boolean;
  maxTokens?: number;
};

export type AiResponse = { text: string; provider: string; model: string; inputTokens: number | null; outputTokens: number | null };

export class AiNotConfiguredError extends Error {
  constructor() {
    super("AI isn't set up yet. Add GEMINI_API_KEY, ANTHROPIC_API_KEY or OPENAI_API_KEY to the server environment.");
    this.name = "AiNotConfiguredError";
  }
}

export class AiProviderError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = "AiProviderError";
  }
}

// "gemini-flash-latest" is Google's alias for its current Flash model.
const DEFAULT_MODELS = { gemini: "gemini-flash-latest", anthropic: "claude-sonnet-5-5", openai: "gpt-5.4-mini" } as const;
type ProviderName = keyof typeof DEFAULT_MODELS;
const ORDER: ProviderName[] = ["gemini", "anthropic", "openai"];
const KEY_VARS: Record<ProviderName, string> = { gemini: "GEMINI_API_KEY", anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY" };

export function aiConfig(): { provider: ProviderName; model: string; key: string } | null {
  const keys = Object.fromEntries(ORDER.map((p) => [p, process.env[KEY_VARS[p]]?.trim() || ""])) as Record<ProviderName, string>;
  const wanted = process.env.AI_PROVIDER?.trim().toLowerCase() as ProviderName | undefined;
  const provider = wanted && ORDER.includes(wanted) && keys[wanted] ? wanted : ORDER.find((p) => keys[p]);
  if (!provider) return null;
  return { provider, model: process.env.AI_MODEL?.trim() || DEFAULT_MODELS[provider], key: keys[provider] };
}

export function isAiConfigured(): boolean {
  return aiConfig() !== null;
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (error) {
    throw new AiProviderError(`Couldn't reach the AI service: ${(error as Error).message}`);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message = ((data.error as { message?: string } | undefined)?.message ?? `HTTP ${res.status}`).slice(0, 300);
    throw new AiProviderError(message, res.status);
  }
  return data;
}

export async function generate(req: AiRequest): Promise<AiResponse> {
  const config = aiConfig();
  if (!config) throw new AiNotConfiguredError();
  const maxTokens = req.maxTokens ?? 4000;

  if (config.provider === "gemini") {
    const data = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
      { "x-goog-api-key": config.key },
      {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: "user", parts: [{ text: req.prompt }] }],
        // Thinking models count their reasoning against this limit, so allow extra room.
        generationConfig: { maxOutputTokens: maxTokens * 4, ...(req.json ? { responseMimeType: "application/json" } : {}) },
      },
    );
    const candidate = (data.candidates as { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[] | undefined)?.[0];
    const usage = data.usageMetadata as { promptTokenCount?: number; candidatesTokenCount?: number } | undefined;
    const text = (candidate?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
    if (!text && candidate?.finishReason) throw new AiProviderError(`The AI stopped without an answer (${candidate.finishReason}).`);
    return { text, provider: "gemini", model: config.model, inputTokens: usage?.promptTokenCount ?? null, outputTokens: usage?.candidatesTokenCount ?? null };
  }

  if (config.provider === "anthropic") {
    const data = await post(
      "https://api.anthropic.com/v1/messages",
      { "x-api-key": config.key, "anthropic-version": "2023-06-01" },
      {
        model: config.model,
        max_tokens: maxTokens,
        system: req.system + (req.json ? "\n\nRespond with one JSON object only. No prose before or after it, no code fences." : ""),
        messages: [{ role: "user", content: req.prompt }],
      },
    );
    const content = Array.isArray(data.content) ? (data.content as { type: string; text?: string }[]) : [];
    const usage = data.usage as { input_tokens?: number; output_tokens?: number } | undefined;
    return {
      text: content.filter((c) => c.type === "text").map((c) => c.text ?? "").join(""),
      provider: "anthropic",
      model: config.model,
      inputTokens: usage?.input_tokens ?? null,
      outputTokens: usage?.output_tokens ?? null,
    };
  }

  const data = await post(
    "https://api.openai.com/v1/chat/completions",
    { authorization: `Bearer ${config.key}` },
    {
      model: config.model,
      max_completion_tokens: maxTokens,
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: req.prompt },
      ],
      ...(req.json ? { response_format: { type: "json_object" } } : {}),
    },
  );
  const choice = (data.choices as { message?: { content?: string } }[] | undefined)?.[0];
  const usage = data.usage as { prompt_tokens?: number; completion_tokens?: number } | undefined;
  return {
    text: choice?.message?.content ?? "",
    provider: "openai",
    model: config.model,
    inputTokens: usage?.prompt_tokens ?? null,
    outputTokens: usage?.completion_tokens ?? null,
  };
}

/** Pulls the first JSON object out of a reply (tolerates stray fences or prose). */
export function parseJsonObject(text: string): unknown {
  const cleaned = text.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new AiProviderError("The AI reply wasn't in the expected format.");
  }
}
