import { describe, expect, it } from "vitest";
import { jobtech, parseReliefWeb, parseWwrRss, wwrCountries } from "@/server/ingestion/adapters-world";
import type { FetchJson } from "@/server/ingestion/types";

const rss = `<?xml version="1.0"?><rss><channel>
<item>
  <title>Lemon.io: Senior React Full-stack Developer</title>
  <region>Anywhere in the World</region>
  <country>🇳🇬 Nigeria, 🇰🇪 Kenya, 🇬🇧 United Kingdom of Great Britain and Northern Ireland, 🇺🇸 United States of America, 🇩🇪 Germany</country>
  <skills>AWS, Node.js, React, and TypeScript</skills>
  <category>Full-Stack Programming</category>
  <type>Full-Time</type>
  <description>&lt;p&gt;Build things&lt;/p&gt;</description>
  <pubDate>Tue, 22 Dec 2026 18:58:07 +0000</pubDate>
  <expires_at>Thu, 21 Jan 2027 18:58:07 +0000</expires_at>
  <guid>https://weworkremotely.com/remote-jobs/lemon-io-senior-react-full-stack-developer-9</guid>
  <link>https://weworkremotely.com/remote-jobs/lemon-io-senior-react-full-stack-developer-9?utm_source=rss&amp;utm_medium=feed</link>
</item></channel></rss>`;

describe("We Work Remotely", () => {
  it("reads the feed, splits company from title and files it under Nigeria", () => {
    const [j] = parseWwrRss(rss);
    expect(j).toMatchObject({
      title: "Senior React Full-stack Developer",
      organisationName: "Lemon.io",
      countryHint: "NG",
      remote: true,
      applyUrl: "https://weworkremotely.com/remote-jobs/lemon-io-senior-react-full-stack-developer-9",
    });
    expect(j!.tags).toEqual(["AWS", "Node.js", "React", "TypeScript"]);
    expect(j!.descriptionHtml).toBe("<p>Build things</p>");
    expect(j!.locationText).toBe("Remote (5 countries, including Nigeria and Kenya)");
  });
  it("strips flags from country lists", () => {
    expect(wwrCountries("🇳🇬 Nigeria, 🇧🇴 Bolivia (Plurinational State of)")).toEqual(["Nigeria", "Bolivia"]);
  });
});

describe("ReliefWeb", () => {
  it("reads jobs with their country, city and closing date", () => {
    const [j] = parseReliefWeb({
      data: [
        {
          id: 4123,
          fields: {
            title: "Programme Officer",
            "body-html": "<p>Lead programmes</p>",
            url_alias: "https://reliefweb.int/job/4123/programme-officer",
            source: [{ name: "UNICEF" }],
            country: [{ name: "United Republic of Tanzania", iso3: "tza" }],
            city: [{ name: "Dodoma" }],
            type: [{ name: "Job" }],
            date: { created: "2026-12-20T10:00:00+00:00", closing: "2027-01-15T00:00:00+00:00" },
          },
        },
      ],
    });
    expect(j).toMatchObject({ title: "Programme Officer", organisationName: "UNICEF", city: "Dodoma", countryHint: "TZ", applyUrl: "https://reliefweb.int/job/4123/programme-officer" });
    expect(j!.expiresAt?.slice(0, 10)).toBe("2027-01-15");
  });
});

describe("Arbetsförmedlingen (Sweden)", () => {
  it("maps a JobTech hit", async () => {
    const fetchJson: FetchJson = async () => ({
      hits: [
        {
          id: "31892797",
          headline: "System Developer",
          webpage_url: "https://arbetsformedlingen.se/platsbanken/annonser/31892797",
          publication_date: "2026-12-22T15:31:07",
          application_deadline: "2027-01-17T23:59:59",
          removed: false,
          description: { text: "Build backend services" },
          employer: { name: "Lyko Operations AB" },
          application_details: { url: "https://easyapply.jobs/r/abc" },
          workplace_address: { municipality: "Borlänge", region: "Dalarnas län", country: "Sverige" },
          employment_type: { label: "Vanlig anställning" },
          working_hours_type: { label: "Heltid" },
          workplace_model: { label: null },
          occupation_field: { label: "Data/IT" },
        },
      ],
    });
    const [j] = await jobtech.fetchListings({ pages: 1 }, fetchJson, () => {});
    expect(j).toMatchObject({ title: "System Developer", organisationName: "Lyko Operations AB", countryHint: "SE", city: "Borlänge", applyUrl: "https://easyapply.jobs/r/abc", industry: "Data/IT" });
  });
});
