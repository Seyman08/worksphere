/**
 * Towns and cities people type into search ("developer Lagos"). Each maps to
 * how it's written in job locations and its country, so "Manchester" means
 * Manchester, UK, not Manchester, Pennsylvania.
 */
const PLACES: Record<string, [string, string]> = {
  // Nigeria
  lagos: ["Lagos", "NG"], ikeja: ["Ikeja", "NG"], lekki: ["Lekki", "NG"], "victoria island": ["Victoria Island", "NG"], abuja: ["Abuja", "NG"],
  ibadan: ["Ibadan", "NG"], "port harcourt": ["Port Harcourt", "NG"], kano: ["Kano", "NG"], kaduna: ["Kaduna", "NG"], enugu: ["Enugu", "NG"],
  "benin city": ["Benin City", "NG"], abeokuta: ["Abeokuta", "NG"], onitsha: ["Onitsha", "NG"], warri: ["Warri", "NG"], jos: ["Jos", "NG"],
  ilorin: ["Ilorin", "NG"], owerri: ["Owerri", "NG"], calabar: ["Calabar", "NG"], uyo: ["Uyo", "NG"], akure: ["Akure", "NG"], asaba: ["Asaba", "NG"],
  // Rest of Africa
  accra: ["Accra", "GH"], kumasi: ["Kumasi", "GH"], nairobi: ["Nairobi", "KE"], mombasa: ["Mombasa", "KE"], kisumu: ["Kisumu", "KE"],
  "dar es salaam": ["Dar es Salaam", "TZ"], dodoma: ["Dodoma", "TZ"], arusha: ["Arusha", "TZ"], zanzibar: ["Zanzibar", "TZ"],
  kampala: ["Kampala", "UG"], kigali: ["Kigali", "RW"], "addis ababa": ["Addis Ababa", "ET"], johannesburg: ["Johannesburg", "ZA"],
  "cape town": ["Cape Town", "ZA"], durban: ["Durban", "ZA"], pretoria: ["Pretoria", "ZA"], sandton: ["Sandton", "ZA"], cairo: ["Cairo", "EG"],
  alexandria: ["Alexandria", "EG"], casablanca: ["Casablanca", "MA"], rabat: ["Rabat", "MA"], dakar: ["Dakar", "SN"], abidjan: ["Abidjan", "CI"],
  douala: ["Douala", "CM"], "yaoundé": ["Yaoundé", "CM"], yaounde: ["Yaoundé", "CM"], lusaka: ["Lusaka", "ZM"], harare: ["Harare", "ZW"],
  tunis: ["Tunis", "TN"], lilongwe: ["Lilongwe", "MW"], maputo: ["Maputo", "MZ"], windhoek: ["Windhoek", "NA"], gaborone: ["Gaborone", "BW"],
  freetown: ["Freetown", "SL"], monrovia: ["Monrovia", "LR"], juba: ["Juba", "SS"], mogadishu: ["Mogadishu", "SO"], khartoum: ["Khartoum", "SD"],
  // UK and Ireland
  london: ["London", "GB"], manchester: ["Manchester", "GB"], salford: ["Salford", "GB"], birmingham: ["Birmingham", "GB"], leeds: ["Leeds", "GB"],
  liverpool: ["Liverpool", "GB"], glasgow: ["Glasgow", "GB"], edinburgh: ["Edinburgh", "GB"], bristol: ["Bristol", "GB"], sheffield: ["Sheffield", "GB"],
  newcastle: ["Newcastle", "GB"], nottingham: ["Nottingham", "GB"], leicester: ["Leicester", "GB"], cardiff: ["Cardiff", "GB"], belfast: ["Belfast", "GB"],
  dublin: ["Dublin", "IE"],
  // A few big hubs elsewhere
  berlin: ["Berlin", "DE"], munich: ["Munich", "DE"], paris: ["Paris", "FR"], amsterdam: ["Amsterdam", "NL"], stockholm: ["Stockholm", "SE"],
  dubai: ["Dubai", "AE"], toronto: ["Toronto", "CA"], "new york": ["New York", "US"], singapore: ["Singapore", "SG"],
};

const KEYS = Object.keys(PLACES).sort((a, b) => b.length - a.length);

/**
 * Finds a known place in a search: "wordpress developer in Lagos" becomes
 * { rest: "wordpress developer", place: "Lagos", country: "NG" }.
 */
export function extractPlace(query: string | null | undefined): { rest: string; place: string | null; country: string | null } {
  const q = (query ?? "").trim();
  if (!q) return { rest: "", place: null, country: null };
  const lower = q.toLowerCase();
  for (const key of KEYS) {
    const m = new RegExp(`(^|[\\s,(])(?:in\\s+|near\\s+)?${key.replace(/ /g, "\\s+")}(?=$|[\\s,)])`, "i").exec(lower);
    if (!m) continue;
    const [place, country] = PLACES[key]!;
    const rest = (q.slice(0, m.index) + " " + q.slice(m.index + m[0].length)).replace(/\b(jobs?|vacanc(?:y|ies))\s*$/i, "").replace(/\s+/g, " ").trim();
    return { rest: rest.replace(/^(jobs?|vacanc(?:y|ies))$/i, ""), place, country };
  }
  return { rest: q, place: null, country: null };
}
