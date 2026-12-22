import { describe, expect, it } from "vitest";
import { marketplaceLinks } from "@/lib/marketplaces";

describe("freelance marketplace links", () => {
  it("includes Twine and only uses https links", () => {
    const links = marketplaceLinks("");
    expect(links.map((l) => l.name)).toContain("Twine");
    for (const l of links) expect(l.href).toMatch(/^https:\/\//);
  });

  it("carries the search keyword safely where the site supports it", () => {
    const upwork = marketplaceLinks("brand strategist & <b>").find((l) => l.key === "upwork")!;
    expect(upwork.href).toBe("https://www.upwork.com/nx/search/jobs/?q=brand%20strategist%20%26%20%3Cb%3E");
  });
});
