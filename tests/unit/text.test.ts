import { describe, expect, it } from "vitest";
import { cleanDescription, htmlToText } from "@/lib/text";

describe("listing descriptions", () => {
  it("removes HTML that was encoded inside real tags (the Celonis case)", () => {
    const raw = '<div>&lt;div class="content-intro"&gt;&lt;p&gt;Celonis is the trusted platform.&lt;/p&gt;&lt;/div&gt;&lt;p&gt;&lt;strong&gt;Help us build.&lt;/strong&gt;&lt;/p&gt;&lt;h2&gt;Your role&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Lead demos&lt;/li&gt;&lt;/ul&gt;</div>';
    const out = htmlToText(raw)!;
    expect(out).not.toMatch(/<|&lt;/);
    expect(out).toContain("Celonis is the trusted platform.");
    expect(out).toContain("Your role");
    expect(out).toContain("• Lead demos");
  });

  it("removes HTML that was stored as text before this fix", () => {
    expect(cleanDescription("<p>Hello</p><p>World</p>")).toBe("Hello\n\nWorld");
  });

  it("leaves clean text and ordinary symbols alone", () => {
    expect(cleanDescription("Pay: £30k–£35k\nBenefits & more")).toBe("Pay: £30k–£35k\nBenefits & more");
    expect(htmlToText("Salary &lt; 50k for juniors")).toBe("Salary < 50k for juniors");
  });

  it("never lets scripts through, however they're encoded", () => {
    expect(htmlToText("&lt;script&gt;alert(1)&lt;/script&gt;Safe")).toBe("Safe");
  });
});
