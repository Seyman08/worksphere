import type { FetchJson } from "./types";

const USER_AGENT = `Worksphere-Ingest/1.0 (+${process.env.NEXT_PUBLIC_SITE_URL ?? "https://localhost"})`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Thrown once a run's time is used up, so it stops fetching and saves what it has. */
export const OUT_OF_TIME = "Out of time for this run";

/**
 * Polite JSON fetcher: identifies itself, times out, retries transient
 * failures with backoff, honours Retry-After, and spaces out requests.
 */
export function createFetchJson(opts: { timeoutMs?: number; retries?: number; minIntervalMs?: number; deadline?: number } = {}): FetchJson {
  const { timeoutMs = 20_000, retries = 2, minIntervalMs = 250, deadline } = opts;
  let last = 0;

  return async function fetchJson(url: string, init: Parameters<FetchJson>[1] = {}): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      if (deadline && Date.now() >= deadline) throw new Error(OUT_OF_TIME);
      const wait = last + minIntervalMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();

      let res: Response;
      try {
        res = await fetch(url, {
          method: init.method ?? "GET",
          body: init.body === undefined ? undefined : JSON.stringify(init.body),
          headers: {
            Accept: init.text ? "application/xml, text/xml, */*" : "application/json",
            "User-Agent": USER_AGENT,
            ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
            ...init.headers,
          },
          signal: AbortSignal.timeout(deadline ? Math.max(1000, Math.min(timeoutMs, deadline - Date.now())) : timeoutMs),
          redirect: "follow",
        });
      } catch (error) {
        if (attempt < retries) {
          await sleep(1000 * 2 ** attempt);
          continue;
        }
        throw new Error(`Request failed for ${new URL(url).host}: ${(error as Error).message}`);
      }

      if (res.ok) return init.text ? res.text() : res.json();

      const retryable = res.status === 429 || res.status >= 500;
      if (retryable && attempt < retries) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 60) * 1000 : 1000 * 2 ** (attempt + 1));
        continue;
      }
      // Path only: never echo query strings, which can contain API keys.
      throw new Error(`${new URL(url).host} responded ${res.status} for ${new URL(url).pathname.replace(/\/api\/[0-9a-f-]{20,}/i, "/api/<key>")}`);
    }
  };
}
