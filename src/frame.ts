// What every page of Jono Dash shares: fonts, themes, light or dark, the sync line, syncing, the installable app.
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

import { desktopFetch } from "./desktop.ts";
import { hubClient, type HubView } from "./hub/client.ts";
import { problemText } from "./hub/records.ts";
import { ago } from "./time.ts";

export const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
export const hub = hubClient(desktopFetch());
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

// ---------------------------------------------------------------- the sync line
export function syncLine(v: HubView, now: number) {
  const s = $("#sync");
  s.className = `sync ${!v.connected ? "off" : v.syncing ? "busy" : v.problem ? "warn" : ""}`;
  const age = v.lastSync ? `Synced ${ago(v.lastSync, now)}` : "Not synced yet";
  const left = v.waiting ? ` ${v.waiting} change${v.waiting > 1 ? "s" : ""} to send.` : "";
  s.querySelector("span")!.textContent = !v.connected ? "Not connected: open Settings"
    : v.syncing ? (v.lastSync ? `Syncing… (${age.toLowerCase()})` : "Syncing…") : v.problem ? `${age}. ${problemText(v.problem)}${left}` : age;
}

/** Draw now, on every change, and as time passes; sync on open, on focus and every minute while visible. */
export function start(render: () => void) {
  hub.subscribe(render);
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
}
