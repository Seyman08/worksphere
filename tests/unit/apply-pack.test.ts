import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}), createAdminClient: () => ({}) }));
import { packSize } from "@/server/apply-pack";

describe("apply pack size", () => {
  it("gives Premium 10, Pro 5 and Free 3 jobs a day", () => {
    expect(packSize({ email_integrations: true, ai_cv: true })).toBe(10);
    expect(packSize({ ai_cv: true })).toBe(5);
    expect(packSize({})).toBe(3);
  });
});
