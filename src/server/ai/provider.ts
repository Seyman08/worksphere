/**
 * Provider-neutral LLM access. Server-side only: keys never reach the browser.
 *
 * Set one or more keys: GROQ_API_KEY (Groq, free plan), XAI_API_KEY (Grok),
 * GEMINI_API_KEY, OPENROUTER_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY.
 * With several set, each request tries them in turn: if one is out of free
 * uses, busy, refusing the key or not set up for billing, the next one is
 * used, so people don't see a failure. AI_PROVIDER picks which goes first.
 * Models: <PROVIDER>_MODEL (e.g. GROQ_MODEL), or AI_MODEL for the first one.
 * A Groq key (gsk_…) or Grok key (xai-…) works whichever of the two boxes it's in.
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
    super("AI isn't set up yet. Add GROQ_API_KEY, XAI_API_KEY or GEMINI_API_KEY to the server environment.");
    this.name = "AiNotConfiguredError";
  }
}

export class AiProviderError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = "AiProviderError";
  }
}

const DEFAULT_MODELS = {
  groq: "openai/gpt-oss-120b",
  xai: "grok-4.3",
  gemini: "gemini-flash-latest", // Google's alias for its current Flash model
  openrouter: "openai/gpt-oss-120b:free",
  anthropic: "claude-sonnet-5-5",
  openai: "gpt-5.4-mini",
} as const;
type ProviderName = keyof typeof DEFAULT_MODELS;
const ORDER: ProviderName[] = ["groq", "xai", "gemini", "openrouter", "anthropic", "openai"];
const KEY_VARS: Record<ProviderName, string> = {
  groq: "GROQ_API_KEY",
  xai: "XAI_API_KEY",
  gemini: "GEMINI_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
};
/** Providers that speak the OpenAI chat format, and where. */
const OPENAI_STYLE: Partial<Record<ProviderName, string>> = {
  groq: "https://api.groq.com/openai/v1",
  xai: "https://api.x.ai/v1",
  openrouter: "https://openrouter.ai/api/v1",
  openai: "https://api.openai.com/v1",
};
/** When a default model has been retired, the best replacement we can find in the provider's own list. */
const MODEL_PREFERENCE: Partial<Record<ProviderName, RegExp[]>> = {
  groq: [/gpt-oss-120b/, /llama-4/, /llama-3\.3-70b/, /qwen/, /gpt-oss/, /llama/],
  xai: [/^grok-\d[\d.]*(-fast)?$/, /^grok-\d/, /^grok/],
  openrouter: [/:free$/],
};

type Config = { provider: ProviderName; model: string; key: string };

/** Which provider a key belongs to, from its look (so a key in the wrong box still works). */
function ownerOf(key: string): ProviderName | null {
  if (key.startsWith("gsk_")) return "groq";
  if (key.startsWith("xai-")) return "xai";
  if (key.startsWith("sk-or-")) return "openrouter";
  if (key.startsWith("sk-ant-")) return "anthropic";
  return null;
}

/** Every configured provider, in the order requests try them. */
export function aiConfigs(env: Record<string, string | undefined> = process.env): Config[] {
  const keys: Partial<Record<ProviderName, string>> = {};
  for (const p of ORDER) {
    const key = env[KEY_VARS[p]]?.trim().replace(/^["']|["']$/g, "");
    if (!key) continue;
    const real = ownerOf(key) ?? p;
    if (!keys[real]) keys[real] = key;
  }
  const wanted = env.AI_PROVIDER?.trim().toLowerCase() as ProviderName | undefined;
  const order = wanted && ORDER.includes(wanted) ? [wanted, ...ORDER.filter((p) => p !== wanted)] : ORDER;
  const list = order.filter((p) => keys[p]);
  return list.map((provider, i) => ({
    provider,
    key: keys[provider]!,
    model: env[`${provider.toUpperCase()}_MODEL`]?.trim() || (i === 0 ? env.AI_MODEL?.trim() : "") || DEFAULT_MODELS[provider],
  }));
}

export function aiConfig(): Config | null {
  return aiConfigs()[0] ?? null;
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
    const err = data.error as { message?: string } | string | undefined;
    const message = ((typeof err === "string" ? err : err?.message) ?? `HTTP ${res.status}`).slice(0, 300);
    throw new AiProviderError(message, res.status);
  }
  return data;
}

/** Worth trying the next provider: out of free uses, busy, key refused, billing, or the model's gone. */
function shouldFallBack(e: unknown): boolean {
  if (!(e instanceof AiProviderError)) return false;
  if (!e.status) return true; // couldn't reach it
  return [401, 402, 403, 404, 408, 429, 500, 502, 503, 504].includes(e.status) || /billing|free tier|quota|credit|rate limit|api key|decommission|not found|does not exist/i.test(e.message);
}

const modelCache = new Map<string, string>();

/** Picks a current model from the provider's own list (used when the default has been retired). */
async function replacementModel(c: Config): Promise<string | null> {
  const base = OPENAI_STYLE[c.provider];
  const prefs = MODEL_PREFERENCE[c.provider];
  if (!base || !prefs) return null;
  try {
    const res = await fetch(`${base}/models`, { headers: { authorization: `Bearer ${c.key}` }, signal: AbortSignal.timeout(10_000) });
    const data = (await res.json().catch(() => ({}))) as { data?: { id?: string }[] };
    const ids = (data.data ?? []).map((m) => m.id ?? "").filter((id) => id && !/whisper|tts|guard|embed|image|vision|audio|transcri/i.test(id));
    for (const re of prefs) {
      const hit = ids.find((id) => re.test(id));
      if (hit) return hit;
    }
  } catch {
    /* fall through */
  }
  return null;
}

async function callOpenAiStyle(c: Config, req: AiRequest, maxTokens: number, json: boolean): Promise<AiResponse> {
  const base = OPENAI_STYLE[c.provider]!;
  const headers: Record<string, string> = { authorization: `Bearer ${c.key}` };
  if (c.provider === "openrouter") Object.assign(headers, { "x-title": "Worksphere" });
  const data = await post(`${base}/chat/completions`, headers, {
    model: c.model,
    ...(c.provider === "openai" ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens * 2 }),
    temperature: c.provider === "openai" ? undefined : 0.4,
    messages: [
      { role: "system", content: req.system + (json ? "\n\nRespond with one JSON object only. No prose before or after it, no code fences." : "") },
      { role: "user", content: req.prompt },
    ],
    ...(json ? { response_format: { type: "json_object" } } : {}),
  });
  const choice = (data.choices as { message?: { content?: string } }[] | undefined)?.[0];
  const usage = data.usage as { prompt_tokens?: number; completion_tokens?: number } | undefined;
  const text = choice?.message?.content ?? "";
  if (!text.trim()) throw new AiProviderError("The AI returned an empty answer.", 502);
  return { text, provider: c.provider, model: c.model, inputTokens: usage?.prompt_tokens ?? null, outputTokens: usage?.completion_tokens ?? null };
}

async function callOne(config: Config, req: AiRequest): Promise<AiResponse> {
  const maxTokens = req.maxTokens ?? 4000;
  if (OPENAI_STYLE[config.provider]) {
    const cacheKey = `${config.provider}:${config.model}`;
    const c = { ...config, model: modelCache.get(cacheKey) ?? config.model };
    try {
      return await callOpenAiStyle(c, req, maxTokens, Boolean(req.json));
    } catch (e) {
      if (!(e instanceof AiProviderError)) throw e;
      // JSON mode not supported by this model: ask in words instead.
      if (req.json && e.status === 400 && /response_format|json/i.test(e.message)) return callOpenAiStyle(c, req, maxTokens, false);
      // Default model retired: find a current one and remember it.
      if ((e.status === 404 || /model|decommission|not found|does not exist/i.test(e.message)) && e.status !== 401 && e.status !== 429) {
        const next = await replacementModel(c);
        if (next && next !== c.model) {
          modelCache.set(cacheKey, next);
          return callOpenAiStyle({ ...c, model: next }, req, maxTokens, Boolean(req.json));
        }
      }
      throw e;
    }
  }
  return callNative(config, req, maxTokens);
}

export async function generate(req: AiRequest): Promise<AiResponse> {
  const configs = aiConfigs();
  if (!configs.length) throw new AiNotConfiguredError();
  let last: unknown = null;
  for (const c of configs) {
    try {
      return await callOne(c, req);
    } catch (e) {
      last = e;
      if (!shouldFallBack(e)) throw e;
      console.warn(`[ai] ${c.provider} failed, trying the next one:`, (e as Error).message);
    }
  }
  throw last;
}

/** Gemini and Anthropic, which have their own formats. */
async function callNative(config: Config, req: AiRequest, maxTokens: number): Promise<AiResponse> {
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
  throw new AiNotConfiguredError();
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
