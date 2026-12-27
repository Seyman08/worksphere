import { describe, expect, it } from "vitest";
import { greenhouse } from "@/server/ingestion/adapters";
import type { FetchJson } from "@/server/ingestion/types";

describe("Greenhouse EU boards", () => {
  it("reads the board's own page data, every page, with each job's description", async () => {
    const calls: string[] = [];
    const fetchJson: FetchJson = async (url) => {
      calls.push(url);
      if (url.includes("/jobs/1?")) return { jobPost: { content: "<p>About us</p>", introduction: "" } };
      if (url.includes("/jobs/2?")) throw new Error("HTTP 500");
      if (url.includes("page=1&")) {
        return {
          board: { name: "Moniepoint" },
          jobPosts: { total_pages: 2, data: [{ id: 1, title: "Data Analyst", absolute_url: "https://job-boards.eu.greenhouse.io/moniepoint/jobs/1", location: "Lagos, Nigeria", published_at: "2026-12-20T08:00:00-04:00", department: { name: "Data" } }] },
        };
      }
      if (url.includes("page=2&")) {
        return { jobPosts: { total_pages: 2, data: [{ id: 2, title: "Engineer", absolute_url: "https://job-boards.eu.greenhouse.io/moniepoint/jobs/2", location: "Enugu, Nigeria", published_at: null }] } };
      }
      throw new Error(`unexpected ${url}`);
    };
    const rows = await greenhouse.fetchListings({ boards: [{ id: "moniepoint", region: "eu" }] }, fetchJson, () => {});
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      externalId: "moniepoint:1",
      title: "Data Analyst",
      organisationName: "Moniepoint",
      locationText: "Lagos, Nigeria",
      industry: "Data",
      descriptionHtml: "<p>About us</p>",
    });
    // A job whose page failed keeps its listing, just without a description.
    expect(rows[1]).toMatchObject({ externalId: "moniepoint:2", descriptionHtml: null });
    // Never the boards-api (it has no EU boards).
    expect(calls.every((u) => u.startsWith("https://job-boards.eu.greenhouse.io/moniepoint"))).toBe(true);
  });
});
