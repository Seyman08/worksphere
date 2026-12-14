import { expect, it } from "vitest";
import { normaliseSupabaseUrl } from "@/lib/env";

it("strips trailing slashes and API paths from the Supabase URL", () => {
  for (const url of ["https://a.supabase.co", "https://a.supabase.co/", "https://a.supabase.co/rest/v1/", " https://a.supabase.co/auth/v1 "])
    expect(normaliseSupabaseUrl(url)).toBe("https://a.supabase.co");
});
