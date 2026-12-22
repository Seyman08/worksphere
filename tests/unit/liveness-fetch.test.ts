import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async (host: string) => [{ address: host === "evil.example" ? "10.0.0.5" : "93.184.216.34" }]),
}));

const { checkJobUrl, isPrivateAddress } = await import("@/server/liveness/check");

afterEach(() => vi.unstubAllGlobals());

describe("visiting a job page", () => {
  it("never visits private or local addresses", async () => {
    expect(isPrivateAddress("192.168.1.10")).toBe(true);
    expect(isPrivateAddress("127.0.0.1")).toBe(true);
    expect(isPrivateAddress("::ffff:10.1.2.3")).toBe(true);
    expect(isPrivateAddress("93.184.216.34")).toBe(false);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect((await checkJobUrl("http://localhost/jobs/1")).result).toBe("unknown");
    expect((await checkJobUrl("https://evil.example/jobs/1")).result).toBe("unknown");
    expect((await checkJobUrl("file:///etc/passwd")).result).toBe("unknown");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("follows redirects and checks each stop", async () => {
    const fetchSpy = vi.fn(async (u: URL) =>
      u.hostname === "jobs.example"
        ? new Response(null, { status: 302, headers: { location: "https://evil.example/steal" } })
        : new Response("ok", { status: 200, headers: { "content-type": "text/html" } }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    expect((await checkJobUrl("https://jobs.example/acme/123")).result).toBe("unknown");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("spots a closed job after a redirect", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: URL) =>
      u.pathname === "/go/123"
        ? new Response(null, { status: 301, headers: { location: "https://employer.example/careers/marketing-lead" } })
        : new Response("<h1>Sorry, this job is no longer available</h1>", { status: 200, headers: { "content-type": "text/html" } }),
    ));
    const r = await checkJobUrl("https://aggregator.example/go/123");
    expect(r.result).toBe("closed");
  });

  it("treats a site that doesn't answer as unknown", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("timeout"); }));
    expect((await checkJobUrl("https://slow.example/jobs/1")).result).toBe("unknown");
  });
});
