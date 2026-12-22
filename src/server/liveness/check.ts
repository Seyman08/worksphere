import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { classifyPage, type Liveness } from "@/lib/liveness";

const UA = `Mozilla/5.0 (compatible; WorksphereLinkCheck/1.0; +${process.env.NEXT_PUBLIC_SITE_URL ?? "https://localhost"})`;
const MAX_BYTES = 400_000;

/** Addresses on private networks or this machine are never fetched. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
}

async function safeUrl(raw: string): Promise<URL | null> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || (u.port && !["80", "443"].includes(u.port)) || u.username || u.password) return null;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return null;
  try {
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) return null;
  } catch {
    return null;
  }
  return u;
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => undefined);
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks).subarray(0, MAX_BYTES));
}

/** Opens a job's page (following up to 5 redirects, each one checked) and judges it. */
export async function checkJobUrl(url: string, timeoutMs = 8000): Promise<Liveness> {
  const deadline = Date.now() + timeoutMs;
  let current = url;
  for (let hop = 0; hop <= 5; hop++) {
    const safe = await safeUrl(current);
    if (!safe) return { result: "unknown", reason: "The link can't be checked" };
    let res: Response;
    try {
      res = await fetch(safe, {
        redirect: "manual",
        headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", "accept-language": "en-GB,en;q=0.8" },
        signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())),
      });
    } catch {
      return { result: "unknown", reason: "The site didn't answer in time" };
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await res.body?.cancel().catch(() => undefined);
      current = new URL(res.headers.get("location")!, safe).toString();
      continue;
    }
    const type = res.headers.get("content-type") ?? "";
    const html = type.includes("html") || type.includes("text") || !type ? await readCapped(res).catch(() => "") : (await res.body?.cancel().catch(() => undefined), "");
    return classifyPage({ status: res.status, originalUrl: url, finalUrl: current, html });
  }
  return { result: "unknown", reason: "Too many redirects" };
}
