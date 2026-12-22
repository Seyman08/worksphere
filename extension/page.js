// These two functions run inside the web page you're on, only when you click
// a button in the popup. Each must be self-contained (no outside variables).

/** Reads the job details the page publishes (schema.org JobPosting), with sensible fallbacks. */
export function extractJob() {
  const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  const htmlToText = (html) => {
    // DOMParser never runs scripts or event handlers from the parsed HTML.
    const doc = new DOMParser().parseFromString(String(html ?? ""), "text/html");
    doc.querySelectorAll("br, p, li, div, h1, h2, h3, h4").forEach((el) => el.append("\n"));
    return (doc.body.textContent ?? "").replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*/g, "\n\n").trim();
  };
  const meta = (sel) => clean(document.querySelector(sel)?.getAttribute("content"));
  const isType = (o, t) => o && (o["@type"] === t || (Array.isArray(o["@type"]) && o["@type"].includes(t)));

  const nodes = [];
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(s.textContent || "null");
      const stack = Array.isArray(data) ? [...data] : [data];
      while (stack.length) {
        const n = stack.pop();
        if (!n || typeof n !== "object") continue;
        nodes.push(n);
        if (Array.isArray(n["@graph"])) stack.push(...n["@graph"]);
      }
    } catch {
      /* ignore broken JSON on the page */
    }
  }
  const job = nodes.find((n) => isType(n, "JobPosting"));

  const canonical = document.querySelector('link[rel="canonical"]')?.href;
  const url = canonical && new URL(canonical).origin === location.origin ? canonical : location.href;
  const selected = clean(window.getSelection?.().toString());

  if (job) {
    const org = typeof job.hiringOrganization === "string" ? job.hiringOrganization : job.hiringOrganization?.name;
    const places = (Array.isArray(job.jobLocation) ? job.jobLocation : job.jobLocation ? [job.jobLocation] : [])
      .map((l) => {
        const a = l?.address ?? l;
        if (typeof a === "string") return a;
        const country = typeof a?.addressCountry === "string" ? a.addressCountry : a?.addressCountry?.name;
        return [a?.addressLocality, a?.addressRegion, country].filter(Boolean).join(", ");
      })
      .filter(Boolean);
    const types = [].concat(job.employmentType ?? []).map((t) => String(t).toUpperCase());
    const remote = String(job.jobLocationType ?? "").toUpperCase().includes("TELECOMMUTE");
    const category = types.includes("CONTRACTOR") ? "contract" : types.includes("INTERN") ? "internship" : types.includes("TEMPORARY") ? "temporary" : "employment";
    const deadline = typeof job.validThrough === "string" && /^\d{4}-\d{2}-\d{2}/.test(job.validThrough) ? job.validThrough.slice(0, 10) : "";
    return {
      found: "structured",
      url,
      title: clean(job.title || job.name).slice(0, 300),
      organisation_name: clean(org).slice(0, 200),
      location_text: (remote && !places.length ? "Remote" : [...new Set(places)].join(" · ")).slice(0, 200),
      arrangement: remote ? "remote" : "",
      description: htmlToText(job.description).slice(0, 20000),
      deadline,
      category,
    };
  }

  // Freelance marketplaces (Twine, Upwork…) don't publish job data, so their
  // projects come in as freelance work, and the site's name isn't the client.
  const MARKETS = { "twine.net": "Twine", "upwork.com": "Upwork", "fiverr.com": "Fiverr", "freelancer.com": "Freelancer", "peopleperhour.com": "PeoplePerHour", "contra.com": "Contra" };
  const host = location.hostname.replace(/^www\./, "");
  const market = Object.keys(MARKETS).find((d) => host === d || host.endsWith("." + d));

  const h1 = clean(document.querySelector("h1")?.textContent);
  const description = selected || meta('meta[name="description"]') || meta('meta[property="og:description"]') || clean(document.querySelector("main, article")?.textContent).slice(0, 4000);
  return {
    found: "basic",
    url,
    title: (h1 || meta('meta[property="og:title"]') || clean(document.title)).slice(0, 300),
    organisation_name: market ? `${MARKETS[market]} client` : meta('meta[property="og:site_name"]').slice(0, 200),
    location_text: market ? "Remote" : "",
    arrangement: market ? "remote" : "",
    description: description.slice(0, 20000),
    deadline: "",
    category: market ? "freelance" : "employment",
  };
}

/**
 * Puts the user's profile details into empty fields of the application form.
 * Never touches passwords, file uploads, filled-in fields, or the submit button.
 */
export function fillForm(profile) {
  const RULES = [
    ["firstName", (d, ac) => ac === "given-name" || /\b(first|given|fore)[ _-]?name\b|\bfirstname\b|\bfname\b/.test(d)],
    ["lastName", (d, ac) => ac === "family-name" || /\b(last|family|sur)[ _-]?name\b|\blastname\b|\bsurname\b|\blname\b/.test(d)],
    ["email", (d, ac, type) => type === "email" || ac === "email" || /\be-?mail\b/.test(d)],
    ["phone", (d, ac, type) => type === "tel" || ac === "tel" || /\b(phone|mobile|telephone|cell)\b/.test(d)],
    ["github", (d) => /\bgithub\b/.test(d)],
    ["linkedin", (d) => /\blinked ?in\b/.test(d)],
    ["website", (d, ac, type) => /\b(website|portfolio|personal (site|url)|blog)\b/.test(d) || (type === "url" && !/\b(linkedin|github|twitter|x\.com)\b/.test(d))],
    ["currentCompany", (d, ac) => ac === "organization" || /\b(current (company|employer)|company name|employer|organi[sz]ation)\b/.test(d)],
    ["currentTitle", (d, ac) => ac === "organization-title" || /\b(current (job )?(title|role|position)|job title|headline)\b/.test(d)],
    ["city", (d, ac) => ac === "address-level2" || /\b(city|town)\b/.test(d)],
    ["location", (d) => /\b(location|where are you (based|located)|current location)\b/.test(d)],
    ["fullName", (d, ac) => ac === "name" || /\b(full[ _-]?name|your name|candidate name|legal name)\b|^name\b|\bname$/.test(d)],
  ];
  const labelFor = (el) => {
    const parts = [];
    if (el.id) document.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`).forEach((l) => parts.push(l.textContent));
    const wrap = el.closest("label");
    if (wrap) parts.push(wrap.textContent);
    const by = el.getAttribute("aria-labelledby");
    if (by) by.split(/\s+/).forEach((id) => parts.push(document.getElementById(id)?.textContent ?? ""));
    return parts.join(" ");
  };
  const setValue = (el, value) => {
    // Use the native setter so sites built with React, Vue etc. notice the change.
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.style.outline = "2px solid #2f5fd6";
    el.style.outlineOffset = "1px";
    setTimeout(() => {
      el.style.outline = "";
      el.style.outlineOffset = "";
    }, 4000);
  };

  const filled = [];
  const used = new Set();
  const inputs = document.querySelectorAll("input, textarea");
  for (const el of inputs) {
    const type = (el.getAttribute("type") || "text").toLowerCase();
    if (el instanceof HTMLInputElement && !["text", "email", "tel", "url", "search", ""].includes(type)) continue;
    if (el.disabled || el.readOnly || el.value || el.offsetParent === null) continue;
    const ac = (el.getAttribute("autocomplete") || "").toLowerCase().trim();
    if (ac === "off" && !el.name) continue;
    const d = [el.name, el.id, el.getAttribute("placeholder"), el.getAttribute("aria-label"), labelFor(el)]
      .join(" ")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[_\-[\]]+/g, " ")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
    if (!d && !ac) continue;
    // Decide what the field is first, then skip it if we don't have that detail.
    const rule = RULES.find(([, test]) => test(d, ac, type));
    if (!rule || !profile[rule[0]]) continue;
    const [key] = rule;
    // Each detail fills one field, except email (some forms ask twice to confirm).
    if (used.has(key) && key !== "email") continue;
    setValue(el, String(profile[key]));
    used.add(key);
    filled.push(key);
  }
  return { filled: filled.length, keys: [...new Set(filled)] };
}
