// The dashboard: tiles and settings. What it shares with other pages is in frame.ts; tiles live in src/tiles/.
import { $, hub, start, syncLine } from "./frame.ts";
import "./calendar/calendar.css";
import { problemText, testText, urlProblem } from "./hub/records.ts";
import { TILES } from "./tiles/index.ts";
import { arrange, esc, type TileContext } from "./tiles/registry.ts";
import { localZone } from "./time.ts";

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
  $("#tiles").innerHTML = tiles.map((t) => {
    let body: string;
    try { body = t.today(ctx); } catch { body = `<p class="muted">This tile couldn't draw itself.</p>`; }
    const link = t.link?.(ctx);
    const right = t.status === "coming" ? `<span class="tag">Coming</span>`
      : link ? `<a class="go" href="${esc(link.href)}"${/^https?:/.test(link.href) ? ` target="_blank" rel="noopener"` : ""}>${esc(link.label)} →</a>` : "";
    return `<section class="tile ${esc(t.size ?? "normal")}${t.status === "coming" ? " coming" : ""}" data-tile="${esc(t.id)}" aria-labelledby="t-${esc(t.id)}">
      <header><div><h2 id="t-${esc(t.id)}">${esc(t.title)}</h2>${t.blurb ? `<p>${esc(t.blurb)}</p>` : ""}</div>${right}</header>
      <div class="body">${body}</div></section>`;
  }).join("");
}

document.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("[data-open-settings]")) openSettings();
});
$("#sync").addEventListener("click", () => (hub.view().connected ? hub.sync() : openSettings()));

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
  if (!confirm("Disconnect this browser from the hub? The address, key and synced copy are removed from this browser" + (hub.view().waiting ? ", with movie changes the hub doesn't have yet." : "."))) return;
  hub.disconnect();
  dlg.close();
});
$("#settingsForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const c = entered();
  if (!c) return;
  hub.connect(c);
  dlg.close();
  hub.sync();
});

start(render);
if (location.hash === "#settings") { history.replaceState(null, "", "./"); openSettings(); }
