// The frame: header, tiles, settings, syncing. Tiles live in src/tiles/.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/red-hat-display/700.css";
import "@fontsource/red-hat-display/800.css";
import "@fontsource/red-hat-text/400.css";
import "@fontsource/red-hat-text/600.css";
import "@fontsource/red-hat-text/700.css";
import "@fontsource/dm-serif-display/400.css";
import "@fontsource-variable/dm-sans/wght.css";
import "./styles/themes.css";
import "./styles/app.css";

import { desktopFetch, invoke, isDesktop, type DesktopSettings } from "./desktop.ts";
import { hubClient } from "./hub/client.ts";
import { RingView } from "./ring/ring.ts";
import { problemText, testText, urlProblem } from "./hub/records.ts";
import { TILES } from "./tiles/index.ts";
import { arrange, esc, type TileContext } from "./tiles/registry.ts";
import { ago, localZone } from "./time.ts";

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const hub = hubClient(desktopFetch());
const root = document.documentElement;

// ---------------------------------------------------------------- theme and look
const THEMES = ["fog", "panel", "canopy"];
const THEME_COLOR: Record<string, [string, string]> = { fog: ["#e6ebee", "#121d25"], panel: ["#121212", "#000000"], canopy: ["#173f33", "#0b2a20"] };
const SUN = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
const MOON = `<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>`;
function save(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* private mode */ } }
function paintLook() {
  const dark = root.dataset.look === "dark";
  $("#look").innerHTML = dark ? SUN : MOON;
  $("#look").title = dark ? "Switch to light" : "Switch to dark";
  document.querySelector('meta[name="theme-color"]')!.setAttribute("content", THEME_COLOR[root.dataset.theme ?? "fog"][dark ? 1 : 0]);
}
const themeSel = $<HTMLSelectElement>("#theme");
themeSel.value = THEMES.includes(root.dataset.theme ?? "") ? root.dataset.theme! : "fog";
themeSel.addEventListener("change", () => { root.dataset.theme = themeSel.value; save("jonodash:theme", themeSel.value); paintLook(); });
$("#look").addEventListener("click", () => { root.dataset.look = root.dataset.look === "dark" ? "light" : "dark"; save("jonodash:look", root.dataset.look); paintLook(); });
paintLook();

// ---------------------------------------------------------------- rendering
function order(key: string): string[] {
  try { const v = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
}

function render() {
  const v = hub.view();
  const now = Date.now();
  const tz = localZone();
  const hour = new Date(now).getHours();
  $("#hello").textContent = `${hour < 4 ? "Up late" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}, Jono`;
  $("#date").textContent = new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  // sync line
  const s = $("#sync");
  s.className = `sync ${!v.connected ? "off" : v.syncing ? "busy" : v.problem ? "warn" : ""}`;
  const age = v.lastSync ? `Synced ${ago(v.lastSync, now)}` : "Not synced yet";
  s.querySelector("span")!.textContent = !v.connected ? "Not connected: open Settings" : v.syncing ? (v.lastSync ? `Syncing… (${age.toLowerCase()})` : "Syncing…") : v.problem ? `${age}. ${problemText(v.problem)}` : age;

  // a notice when there's nothing to show
  const notice = $("#notice");
  notice.innerHTML = !v.connected
    ? `<div class="notice"><p>Connect the Now hub to fill the tiles. It's the same hub Now and Backplan use.</p><button class="btn primary" data-open-settings>Connect</button></div>`
    : v.problem === "key"
      ? `<div class="notice"><p>${esc(problemText("key"))}</p><button class="btn" data-open-settings>Settings</button></div>` : "";

  const ctx: TileContext = { records: v.records, now, tz, connected: v.connected, lastSync: v.lastSync, sheetUrl: v.sheetUrl };
  const tiles = arrange(TILES, order("jonodash:order"), order("jonodash:hidden"));
  $("#tiles").innerHTML = tiles.map((t) => {
    let body: string;
    try { body = t.today(ctx); } catch { body = `<p class="muted">This tile couldn't draw itself.</p>`; }
    const link = t.link?.(ctx);
    const right = t.status === "coming" ? `<span class="tag">Coming</span>`
      : link ? `<a class="go" href="${esc(link.href)}" target="_blank" rel="noopener">${esc(link.label)} →</a>` : "";
    return `<section class="tile ${esc(t.size ?? "normal")}${t.status === "coming" ? " coming" : ""}" data-tile="${esc(t.id)}" aria-labelledby="t-${esc(t.id)}">
      <header><div><h2 id="t-${esc(t.id)}">${esc(t.title)}</h2>${t.blurb ? `<p>${esc(t.blurb)}</p>` : ""}</div>${right}</header>
      <div class="body">${body}</div></section>`;
  }).join("");
}

hub.subscribe(render);
document.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("[data-open-settings]")) openSettings();
});
$("#sync").addEventListener("click", () => (hub.view().connected ? hub.sync() : openSettings()));

// ---------------------------------------------------------------- the doing ring, over the dashboard
const ring = new RingView(document.body, { hub, standalone: false, onClose: () => { if (location.hash === "#ring") history.replaceState(null, "", location.pathname + location.search); } });
$("#doing").addEventListener("click", () => ring.open());
document.addEventListener("keydown", (e) => {
  if (ring.isOpen || dlg.open || e.ctrlKey || e.altKey || e.metaKey) return;
  const t = e.target as HTMLElement;
  if (t.closest("input, textarea, select, [contenteditable]")) return;
  if (e.key === "n" || e.key === "N") { e.preventDefault(); ring.open(); }
});
if (location.hash === "#ring") queueMicrotask(() => ring.open());

// ---------------------------------------------------------------- settings
const dlg = $<HTMLDialogElement>("#settings");
const urlIn = $<HTMLInputElement>("#hubUrl");
const keyIn = $<HTMLInputElement>("#hubKey");
const result = $("#testResult");
function say(text: string, ok: boolean | null) { result.textContent = text; result.className = `result${ok === null ? "" : ok ? " ok" : " bad"}`; }
function openSettings() {
  const c = hub.config();
  urlIn.value = c?.url ?? "";
  keyIn.value = c?.key ?? "";
  keyIn.type = "password";
  $("#showKey").textContent = "Show";
  $("#showKey").setAttribute("aria-pressed", "false");
  $("#forget").hidden = !c;
  say("", null);
  dlg.showModal();
  if (isDesktop()) loadDesktop();
}

// the laptop app: its global shortcut and starting with the computer
const shortcutIn = $<HTMLInputElement>("#shortcut");
const autostartIn = $<HTMLInputElement>("#autostart");
function desktopNote(d: DesktopSettings) {
  $("#shortcutNote").innerHTML = (d.shortcutProblem ? `<b>${esc(d.shortcutProblem)}</b> ` : "")
    + `Or bind this command to a key in KDE System Settings → Keyboard → Shortcuts: <code>${esc(d.ringCommand)}</code>`;
}
async function loadDesktop() {
  $("#desktopSettings").hidden = false;
  try {
    const d = await invoke<DesktopSettings>("desktop_settings");
    shortcutIn.value = d.shortcut;
    autostartIn.checked = d.autostart;
    desktopNote(d);
  } catch { $("#shortcutNote").textContent = "Couldn't read the app's settings."; }
}
let recording = false;
$("#recordShortcut").addEventListener("click", () => {
  recording = !recording;
  $("#recordShortcut").textContent = recording ? "Press keys…" : "Record";
  if (recording) shortcutIn.focus();
});
shortcutIn.addEventListener("keydown", (e) => {
  if (!recording) return;
  e.preventDefault();
  if (["Control", "Shift", "Alt", "Meta", "OS", "Super"].includes(e.key)) return;
  const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(Boolean);
  const key = e.code.replace(/^Key/, "").replace(/^Digit/, "");
  shortcutIn.value = [...mods, key].join("+");
  recording = false;
  $("#recordShortcut").textContent = "Record";
});
async function saveDesktop() {
  if (!isDesktop()) return;
  try {
    const d = await invoke<DesktopSettings>("set_desktop_settings", { shortcut: shortcutIn.value.trim() || "Super+N", autostart: autostartIn.checked });
    desktopNote(d);
  } catch { /* the dialog is closing; the tray still has the ring */ }
}
$("#openSettings").addEventListener("click", openSettings);
$("#cancel").addEventListener("click", () => dlg.close());
$("#showKey").addEventListener("click", () => {
  const show = keyIn.type === "password";
  keyIn.type = show ? "text" : "password";
  $("#showKey").textContent = show ? "Hide" : "Show";
  $("#showKey").setAttribute("aria-pressed", String(show));
});
function entered() {
  const url = urlIn.value.trim(), key = keyIn.value.trim();
  const bad = urlProblem(url);
  if (bad) { say(bad, false); return null; }
  if (!key) { say("Paste the key from Now's Settings, Hub.", false); return null; }
  return { url, key };
}
$("#testHub").addEventListener("click", async () => {
  const c = entered();
  if (!c) return;
  say("Testing…", null);
  const t = testText(await hub.test(c));
  say(t.text, t.ok);
});
$("#forget").addEventListener("click", () => {
  if (!confirm("Disconnect this browser from the hub? The address, key and synced copy are removed from this browser.")) return;
  hub.disconnect();
  dlg.close();
});
$("#settingsForm").addEventListener("submit", (e) => {
  e.preventDefault();
  saveDesktop();
  const c = entered();
  if (!c) return;
  hub.connect(c);
  dlg.close();
  hub.sync();
});

// ---------------------------------------------------------------- syncing: on open, on focus, every minute while visible
const SYNC_EVERY = 60_000;
let timer: ReturnType<typeof setInterval> | null = null;
function visible() { return document.visibilityState === "visible"; }
function wake() {
  hub.sync();
  if (!timer) timer = setInterval(() => { if (visible()) hub.sync(); else render(); }, SYNC_EVERY);
}
document.addEventListener("visibilitychange", () => {
  if (visible()) wake();
  else if (timer) { clearInterval(timer); timer = null; }
});
window.addEventListener("focus", () => hub.sync());
window.addEventListener("online", () => hub.sync());
window.addEventListener("offline", render);
// times on the page move on between syncs
setInterval(() => { if (visible()) render(); }, 30_000);

render();
if (visible()) wake();

// ---------------------------------------------------------------- installable app: cache the app shell only
if (import.meta.env.PROD && "serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("./sw.js").catch(() => { /* works without it, just not offline */ });
}
