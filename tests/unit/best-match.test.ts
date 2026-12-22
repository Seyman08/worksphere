import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const { profileSearchQuery } = await import("@/server/discovery");

describe("finding someone's best matches", () => {
  it("searches for their target roles as phrases and their skills", () => {
    expect(profileSearchQuery({ preferredTitles: ["WordPress Developer", "Front-end Developer"], skills: ["PHP", "WordPress", "React"] })).toBe(
      '"wordpress developer" or "wordpress engineer" or "front end developer" or "frontend developer" or "front end engineer" or "frontend engineer" or php or wordpress or react',
    );
  });
  it("strips symbols so the search can't be tricked, and handles an empty profile", () => {
    expect(profileSearchQuery({ preferredTitles: ['Dev" or (x'], skills: ["!", "C#"] })).toBe('"dev or x" or c#');
    expect(profileSearchQuery({ preferredTitles: [], skills: [] })).toBeNull();
  });
});
