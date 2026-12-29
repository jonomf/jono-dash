// The dashboard: tiles and settings. What it shares with other pages is in frame.ts; tiles live in src/tiles/.
import { $, hub, start, syncLine } from "./frame.ts";
import "./calendar/calendar.css";
import { desktopFetch, invoke, isDesktop, type DesktopSettings } from "./desktop.ts";
import { FlickView } from "./flick/view.ts";
import { RingView } from "./ring/ring.ts";
import { problemText, testText, urlProblem } from "./hub/records.ts";
import { TILES } from "./tiles/index.ts";
import { arrange, esc, type TileContext } from "./tiles/registry.ts";
import { ago, localZone } from "./time.ts";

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

  syncLine(v, now);

  // a notice when there's nothing to show
  const notice = $("#notice");
  notice.innerHTML = !v.connected
    ? `<div class="notice"><p>Connect the Now hub to fill the tiles. It's the same hub Now and Backplan use.</p><button class="btn primary" data-open-settings>Connect</button></div>`
    : v.problem === "key"
      ? `<div class="notice"><p>${esc(problemText("key"))}</p><button class="btn" data-open-settings>Settings</button></div>` : "";

  const ctx: TileContext = { records: v.records, now, tz, connected: v.connected, lastSync: v.lastSync, sheetUrl: v.sheetUrl };
  const tiles = arrange(TILES, order("jonodash:order"), order("jonodash:hidden"));
  // Flick keeps its place (a swipe may be under way on it); the others are drawn afresh after it
  document.querySelectorAll("#tiles > [data-tile]").forEach((x) => x.remove());
  $("#tiles").insertAdjacentHTML("beforeend", tiles.map((t) => {
    let body: string;
    try { body = t.today(ctx); } catch { body = `<p class="muted">This tile couldn't draw itself.</p>`; }
    const link = t.link?.(ctx);
    const right = t.status === "coming" ? `<span class="tag">Coming</span>`
      : link ? `<a class="go" href="${esc(link.href)}"${/^https?:/.test(link.href) ? ` target="_blank" rel="noopener"` : ""}>${esc(link.label)} →</a>` : "";
    return `<section class="tile ${esc(t.size ?? "normal")}${t.status === "coming" ? " coming" : ""}" data-tile="${esc(t.id)}" aria-labelledby="t-${esc(t.id)}">
      <header><div><h2 id="t-${esc(t.id)}">${esc(t.title)}</h2>${t.blurb ? `<p>${esc(t.blurb)}</p>` : ""}</div>${right}</header>
      <div class="body">${body}</div></section>`;
  }).join(""));
  flick.draw();
}

// ---------------------------------------------------------------- Flick: the phone's zones, first on the page
const flick = new FlickView($("#flick"), { hub, connect: () => openSettings() });
$("#flickSettings").addEventListener("click", () => flick.settings());

document.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("[data-open-settings]")) openSettings();
});
$("#sync").addEventListener("click", () => (hub.view().connected ? hub.sync() : openSettings()));

// ---------------------------------------------------------------- the doing ring, over the dashboard
const ring = new RingView(document.body, { hub, standalone: false, onClose: () => { if (location.hash === "#ring") history.replaceState(null, "", location.pathname + location.search); } });
$("#doing").addEventListener("click", () => ring.open());
document.addEventListener("keydown", (e) => {
  if (ring.isOpen || flick.isOpen || dlg.open || e.ctrlKey || e.altKey || e.metaKey) return;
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
  if (!confirm("Disconnect this browser from the hub? The address, key and synced copy are removed from this browser" + (hub.view().waiting ? ", with changes the hub doesn't have yet." : "."))) return;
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

start(render);
if (location.hash === "#settings") { history.replaceState(null, "", "./"); openSettings(); }
