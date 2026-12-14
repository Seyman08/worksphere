import { COUNTRIES } from "@/lib/countries";

/**
 * Lower-case country names, common alternative names and major cities,
 * mapped to ISO codes. Longest first, so "papua new guinea" wins over
 * "guinea". Two-letter entries are limited to unambiguous ones.
 */
const EXTRA: Record<string, string> = {
  uk: "GB", "u k": "GB", "united kingdom": "GB", "great britain": "GB", britain: "GB", england: "GB", scotland: "GB",
  wales: "GB", "northern ireland": "GB", london: "GB", manchester: "GB", birmingham: "GB", edinburgh: "GB", glasgow: "GB",
  leeds: "GB", bristol: "GB", salford: "GB", liverpool: "GB", cambridge: "GB", oxford: "GB",
  us: "US", usa: "US", "u s": "US", "u s a": "US", "united states": "US", "united states of america": "US",
  "new york": "US", "san francisco": "US", "los angeles": "US", seattle: "US", boston: "US", chicago: "US", austin: "US",
  denver: "US", atlanta: "US", miami: "US", "washington dc": "US",
  uae: "AE", "united arab emirates": "AE", dubai: "AE", "abu dhabi": "AE",
  holland: "NL", amsterdam: "NL", deutschland: "DE", berlin: "DE", munich: "DE", hamburg: "DE",
  paris: "FR", madrid: "ES", barcelona: "ES", lisbon: "PT", dublin: "IE", rome: "IT", milan: "IT", stockholm: "SE",
  copenhagen: "DK", oslo: "NO", helsinki: "FI", warsaw: "PL", zurich: "CH", vienna: "AT", brussels: "BE", prague: "CZ",
  toronto: "CA", vancouver: "CA", montreal: "CA", sydney: "AU", melbourne: "AU", auckland: "NZ",
  lagos: "NG", abuja: "NG", ibadan: "NG", "port harcourt": "NG", nairobi: "KE", accra: "GH", cairo: "EG",
  johannesburg: "ZA", "cape town": "ZA", kigali: "RW", kampala: "UG",
  bangalore: "IN", bengaluru: "IN", mumbai: "IN", delhi: "IN", "new delhi": "IN", hyderabad: "IN", pune: "IN",
  singapore: "SG", tokyo: "JP", seoul: "KR", "hong kong": "HK", "sao paulo": "BR", "mexico city": "MX",
  "south korea": "KR", "korea": "KR", "czechia": "CZ", "czech republic": "CZ", "ivory coast": "CI", turkiye: "TR",
};

const entries = new Map<string, string>();
for (const c of COUNTRIES) {
  entries.set(c.name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim(), c.code);
}
for (const [alias, code] of Object.entries(EXTRA)) entries.set(alias, code);

export const COUNTRY_ALIASES: Map<string, string> = new Map([...entries.entries()].sort((a, b) => b[0].length - a[0].length));
