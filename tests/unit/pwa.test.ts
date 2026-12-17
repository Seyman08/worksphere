import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import manifest from "@/app/manifest";

vi.mock("server-only", () => ({}));
const sendNotification = vi.fn();
vi.mock("web-push", () => ({ setVapidDetails: vi.fn(), sendNotification: (...a: unknown[]) => sendNotification(...a) }));

describe("installable app", () => {
  it("has a manifest with icons that exist", () => {
    const m = manifest();
    expect(m).toMatchObject({ name: "Worksphere", display: "standalone", start_url: "/overview?source=app" });
    for (const icon of m.icons ?? []) expect(existsSync(`public${icon.src}`)).toBe(true);
    expect(m.icons?.some((i) => i.purpose === "maskable")).toBe(true);
  });
  it("never caches private pages in the service worker", () => {
    const sw = readFileSync("public/sw.js", "utf8");
    expect(sw).toContain('event.request.mode !== "navigate"');
    expect(sw).not.toMatch(/cache\.put|caches\.open\([^)]*\)\.then\([^)]*put/);
    // Notification links must stay on this site.
    expect(sw).toContain('data.url.startsWith("/")');
  });
});

describe("push sending", () => {
  it("sends to each device and removes ones that are gone", async () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    vi.stubEnv("VAPID_SUBJECT", "mailto:a@example.com");
    const { sendPushToUser } = await import("@/server/push/send");
    const deleted: string[] = [];
    const subs = [
      { id: "ok", endpoint: "https://push.example/1", p256dh: "k", auth: "a" },
      { id: "gone", endpoint: "https://push.example/2", p256dh: "k", auth: "a" },
    ];
    const admin = {
      from: () => ({
        select: () => ({ eq: async () => ({ data: subs }) }),
        update: () => ({ eq: async () => ({}) }),
        delete: () => ({ eq: async (_c: string, id: string) => (deleted.push(id), {}) }),
      }),
    };
    sendNotification.mockImplementation(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith("/2")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
    });
    const sent = await sendPushToUser(admin as never, "u1", { title: "Hi", body: "x".repeat(500), url: "/reminders" });
    expect(sent).toBe(1);
    expect(deleted).toEqual(["gone"]);
    const payload = JSON.parse(sendNotification.mock.calls[0]![1] as string);
    expect(payload).toMatchObject({ title: "Hi", url: "/reminders" });
    expect(payload.body).toHaveLength(240);
    vi.unstubAllEnvs();
  });
});
