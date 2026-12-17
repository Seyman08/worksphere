import { DEFAULT_SITE } from "./config.js";
import { extractJob, fillForm } from "./page.js";

const $ = (id) => document.getElementById(id);
const FIELDS = ["title", "organisation_name", "location_text", "category", "deadline", "description"];
let state = { site: "", token: "", profile: null, page: null, arrangement: "" };

function show(view) {
  $("connect").hidden = view !== "connect";
  $("main").hidden = view !== "main";
}

function message(id, text, ok) {
  const el = $(id);
  el.textContent = "";
  el.className = `msg ${ok ? "ok" : "bad"}`;
  if (typeof text === "string") el.textContent = text;
  else el.append(...text);
}

function link(href, label) {
  const a = document.createElement("a");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = label;
  return a;
}

function cleanSite(value) {
  try {
    const u = new URL(value.trim());
    if (u.protocol !== "https:" && u.hostname !== "localhost") return null;
    return u.origin;
  } catch {
    return null;
  }
}

async function api(path, options = {}) {
  const res = await fetch(`${state.site}${path}`, {
    ...options,
    headers: { authorization: `Bearer ${state.token}`, "content-type": "application/json", ...(options.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    await chrome.storage.local.remove(["token", "profile"]);
    state.token = "";
    show("connect");
    throw new Error(body.error || "This browser was disconnected. Connect again.");
  }
  if (!res.ok) throw new Error(body.error || "Something went wrong. Please try again.");
  return body;
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function runInPage(func, args = []) {
  const tab = await activeTab();
  if (!tab?.id || !/^https?:/.test(tab.url || "")) throw new Error("This page can't be read. Open a job page on a website first.");
  const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
  return results?.[0]?.result;
}

async function loadProfile() {
  const cached = (await chrome.storage.local.get("profile")).profile;
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.data;
  const me = await api("/api/ext/me");
  await chrome.storage.local.set({ profile: { at: Date.now(), data: me } });
  return me;
}

async function readPage() {
  try {
    const job = await runInPage(extractJob);
    state.page = job;
    state.arrangement = job.arrangement || "";
    for (const f of FIELDS) $(f).value = job[f] || "";
    $("save-form").hidden = false;
    $("read-msg").textContent = job.found === "structured" ? "Found the job details on this page. Check them, then save." : "Couldn't find full job details here. Check and fill in the gaps, then save.";
  } catch (e) {
    $("read-msg").textContent = e.message;
  }
}

async function startMain() {
  show("main");
  $("open-site").href = `${state.site}/discover`;
  try {
    const me = await loadProfile();
    state.profile = me.profile;
    $("who").textContent = me.account?.email || "";
  } catch (e) {
    if (state.token) $("read-msg").textContent = e.message;
    return;
  }
  readPage();
}

$("connect-btn").addEventListener("click", async () => {
  const site = cleanSite($("site").value);
  const code = $("code").value.trim();
  if (!site) return message("connect-msg", "Enter the Worksphere address, starting with https://", false);
  if (!/^wsx_[A-Za-z0-9_-]{30,80}$/.test(code)) return message("connect-msg", "That doesn't look like a connection code.", false);
  $("connect-btn").disabled = true;
  state = { ...state, site, token: code };
  try {
    const me = await api("/api/ext/me");
    await chrome.storage.local.set({ site, token: code, profile: { at: Date.now(), data: me } });
    $("code").value = "";
    startMain();
  } catch (e) {
    message("connect-msg", e.message === "Failed to fetch" ? "Couldn't reach that address. Check it and your connection." : e.message, false);
  } finally {
    $("connect-btn").disabled = false;
  }
});

$("save-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("save-btn").disabled = true;
  message("save-msg", "Saving…", true);
  try {
    const body = Object.fromEntries(FIELDS.map((f) => [f, $(f).value]));
    const r = await api("/api/ext/save", {
      method: "POST",
      body: JSON.stringify({ ...body, url: state.page?.url, arrangement: state.arrangement, track: $("track").checked }),
    });
    const parts = [r.created ? "Saved. " : "Saved (it was already in Worksphere). ", link(r.opportunityUrl, "Open it")];
    if (r.trackedUrl) parts.push(" · ", link(r.trackedUrl, "Open the application"));
    if (r.warning) parts.push(document.createElement("br"), r.warning);
    message("save-msg", parts, true);
  } catch (e) {
    message("save-msg", e.message, false);
    $("save-btn").disabled = false;
  }
});

$("fill-btn").addEventListener("click", async () => {
  $("fill-btn").disabled = true;
  try {
    const me = await loadProfile();
    const result = await runInPage(fillForm, [me.profile]);
    if (!result?.filled) message("fill-msg", "No empty fields here that match your profile. On some sites the form is in a separate frame; try clicking into the form first.", false);
    else message("fill-msg", `Filled ${result.filled} field${result.filled === 1 ? "" : "s"} (outlined in blue). Check them before you submit.`, true);
  } catch (e) {
    message("fill-msg", e.message, false);
  } finally {
    $("fill-btn").disabled = false;
  }
});

$("disconnect").addEventListener("click", async () => {
  await chrome.storage.local.remove(["token", "profile"]);
  state.token = "";
  $("site").value = state.site || DEFAULT_SITE;
  show("connect");
  message("connect-msg", "Disconnected. To stop this code working completely, remove it in Worksphere → Settings → Browser extension.", true);
});

(async () => {
  const saved = await chrome.storage.local.get(["site", "token"]);
  state.site = saved.site || DEFAULT_SITE;
  state.token = saved.token || "";
  $("site").value = state.site;
  if (state.token) startMain();
  else show("connect");
})();
