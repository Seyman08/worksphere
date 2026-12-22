import { describe, expect, it } from "vitest";
import { classifyPage, validThrough } from "@/lib/liveness";

const page = (body: string) => `<html><head><script>var x = "no longer available";</script></head><body>${body}</body></html>`;
const base = { originalUrl: "https://boards.example.com/acme/jobs/12345", finalUrl: "https://boards.example.com/acme/jobs/12345" };

describe("is this job still open?", () => {
  it("says closed when the page is gone", () => {
    expect(classifyPage({ ...base, status: 404, html: "" }).result).toBe("closed");
    expect(classifyPage({ ...base, status: 410, html: "" }).result).toBe("closed");
  });

  it("says closed when the page tells you so", () => {
    for (const msg of [
      "Sorry, this job is no longer available.",
      "This position has been filled.",
      "The job posting has expired",
      "Applications are now closed for this role.",
      "We're no longer accepting applications",
      "The job you are looking for is no longer open",
    ]) {
      expect(classifyPage({ ...base, status: 200, html: page(`<h1>Marketing Lead</h1><p>${msg}</p>`) }).result, msg).toBe("closed");
    }
  });

  it("says closed when the closing date has passed", () => {
    const html = page(`<script type="application/ld+json">{"@type":"JobPosting","validThrough":"2026-11-01T00:00:00Z"}</script><p>Apply now</p>`);
    expect(classifyPage({ ...base, status: 200, html, now: new Date("2026-12-22") }).result).toBe("closed");
    expect(classifyPage({ ...base, status: 200, html, now: new Date("2026-10-01") }).result).toBe("open");
  });

  it("says closed when a job link now lands on the general jobs page", () => {
    expect(classifyPage({ ...base, status: 200, finalUrl: "https://boards.example.com/jobs", html: page("<p>See all our jobs</p>") }).result).toBe("closed");
  });

  it("says open for a normal job page, ignoring words hidden in scripts", () => {
    const r = classifyPage({ ...base, status: 200, html: page("<h1>Campaign Strategist</h1><p>Apply today. Applications close on 12 January.</p>") });
    expect(r.result).toBe("open");
  });

  it("doesn't judge when the site blocks us or errors", () => {
    expect(classifyPage({ ...base, status: 403, html: "" }).result).toBe("unknown");
    expect(classifyPage({ ...base, status: 503, html: "" }).result).toBe("unknown");
    expect(classifyPage({ ...base, status: 200, html: page("<title>Just a moment...</title>Checking your browser") }).result).toBe("unknown");
  });

  it("reads the latest closing date in the page", () => {
    expect(validThrough(`{"validThrough":"2026-01-01"} {"validThrough":"2027-02-01"}`)?.toISOString().slice(0, 7)).toBe("2027-02");
    expect(validThrough("nothing")).toBeNull();
  });
});
