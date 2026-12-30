// Jono Dash: the day page. Planned (Backplan steps) next to done (Now entries) for one day or a
// week, from the same hub as the dashboard. Read-only, but for taking a photo off its shelf.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/red-hat-display/700.css";
import "@fontsource/red-hat-display/800.css";
import "@fontsource/red-hat-text/400.css";
import "@fontsource/red-hat-text/600.css";
import "@fontsource/red-hat-text/700.css";
import "@fontsource/dm-serif-display/400.css";
import "@fontsource-variable/dm-sans/wght.css";
import "../../styles/themes.css";
import "../../styles/app.css";
import "../calendar.css";
import "@fontsource-variable/hanken-grotesk/wght.css";
import "./day.css";
import "./shelf.css";

import { hubClient } from "../../hub/client.ts";
import { problemText, type PlanRec, type Records } from "../../hub/records.ts";
import { ago, DAY_START_HOUR } from "../../time.ts";
import { esc } from "../render.ts";
import { dayWindow, startWords, weekDays, type CalBlock, type Track } from "../layout.ts";
import { mount, type SelectInfo } from "../mount.ts";
import { addDays, clock, dateOfDay, deviceZone, dur, instantOfWall, validZone, zoneName } from "../zone.ts";
import { groupTotals, loggedTotal } from "../../logic/now.ts";
import { books } from "../../logic/books.ts";
import { coverOf } from "../../logic/covers.ts";
import { movies } from "../../logic/movies.ts";
import { shots, takeOff } from "../../logic/photos.ts";
import { story, type Row } from "../../logic/story.ts";
import { movieData } from "../../movies/data.ts";
import { bars } from "../../tiles/now.ts";
import { offer } from "../../logic/ring.ts";
import { shelvesHTML } from "./shelf-view.ts";
import { openedHTML } from "./shot-view.ts";
import { storyHTML } from "./story-view.ts";
import { hubTracks } from "./tracks.ts";

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const root = document.documentElement;
const hub = hubClient();
const HERE = deviceZone();
const H = DAY_START_HOUR;

// ---------------------------------------------------------------- look (same as the dashboard)
const THEMES = ["fog", "panel", "canopy"];
const THEME_COLOR: Record<string, [string, string]> = { fog: ["#e6ebee", "#121d25"], panel: ["#121212", "#000000"], canopy: ["#173f33", "#0b2a20"] };
const SUN = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
const MOON = `<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>`;
const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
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

// ---------------------------------------------------------------- state, kept in the address: #d=2026-06-10&v=week&tz=Asia/Tokyo
interface State { day: number; view: "day" | "week" | "timeline" | "shelves"; tz: string }
const VIEWS = ["day", "week", "timeline", "shelves"] as const;
function readState(): State {
  const q = new URLSearchParams(location.hash.slice(1));
  const tz = q.get("tz") && validZone(q.get("tz")!) ? q.get("tz")! : HERE;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(q.get("d") ?? "");
  const day = m ? instantOfWall(+m[1], +m[2], +m[3], 12, 0, tz) : Date.now();
  return { day, view: VIEWS.find((v) => v === q.get("v")) ?? "day", tz };
}
function writeState(s: State) {
  const q = new URLSearchParams();
  const today = dayWindow(Date.now(), s.tz, H).start === dayWindow(s.day, s.tz, H).start;
  if (!today) { const { y, m, d } = dateOfDay(dayWindow(s.day, s.tz, H).start, s.tz); q.set("d", `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`); }
  if (s.view !== "day") q.set("v", s.view);
  if (s.tz !== HERE) q.set("tz", s.tz);
  const h = q.toString();
  history.replaceState(null, "", h ? `#${h}` : location.pathname + location.search);
}
let state = readState();

// ---------------------------------------------------------------- the calendar
let tracks: Track[] = [];
// zoom: px per hour in the day view (the week uses a bit less)
const ZOOMS = [40, 52, 64, 88, 120, 176];
const coarse = matchMedia("(pointer: coarse)").matches;
let zoom = Number(localStorage.getItem("jonodash:calzoom")) || (coarse ? 88 : 64);
if (!ZOOMS.includes(zoom)) zoom = 64;
const hourHeight = () => (state.view === "week" ? Math.round(zoom * 0.625) : zoom);
const cal = mount($("#cal"), {
  view: state.view === "week" ? "week" : "day", tracks, date: state.day, tz: state.tz, deviceTz: HERE, dayStartHour: H, live: true,
  height: "max(420px, calc(100dvh - 300px))", hourHeight: hourHeight(), label: "Planned and done",
  onSelect: (b, info) => showDetail(b, info),
});

function zones(): string[] {
  const plans = Object.values(hub.view().records).filter((r): r is PlanRec => r.k === "plan" && !r.del).map((p) => p.tz).filter(Boolean);
  return [...new Set([HERE, state.tz, ...plans, "UTC"])].filter(validZone);
}

function paint() {
  const v = hub.view();
  const now = Date.now();
  tracks = hubTracks(v.records, now);
  const win = dayWindow(state.day, state.tz, H);
  const isToday = dayWindow(now, state.tz, H).start === win.start;
  const fmt = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString("en-US", { timeZone: state.tz, ...o });
  const day = (t: number, o: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric" }) => fmt(t + 2 * 3_600_000, o);
  if (state.view === "week") {
    const wk = weekDays(state.day, state.tz, H);
    const thisWeek = wk.some((d) => now >= d.start && now < d.end);
    $("#title").textContent = thisWeek ? "This week" : `Week of ${day(wk[0].start, { month: "long", day: "numeric" })}`;
    $("#date").textContent = `${day(wk[0].start, { weekday: "short", month: "short", day: "numeric" })} – ${day(wk[6].start, { weekday: "short", month: "short", day: "numeric" })} · days from ${clock(win.start, state.tz)}`;
  } else {
    $("#title").textContent = isToday ? "Today" : day(win.start, { weekday: "long" });
    $("#date").textContent = `${day(win.start)} · from ${clock(win.start, state.tz)}`;
  }
  $<HTMLButtonElement>("#today").disabled = state.view === "week" ? weekDays(state.day, state.tz, H).some((d) => now >= d.start && now < d.end) : isToday;
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === state.view));
  $("#prev").setAttribute("aria-label", state.view === "week" ? "Previous week" : "Previous day");
  $("#next").setAttribute("aria-label", state.view === "week" ? "Next week" : "Next day");
  const zs = zones();
  $<HTMLSelectElement>("#zone").innerHTML = zs.map((z) => `<option value="${esc(z)}"${z === state.tz ? " selected" : ""}>${z === HERE ? "here" : esc(z.split("/").pop()!.replace(/_/g, " "))} (${esc(zoneName(now, z))})</option>`).join("");

  const s = $("#sync");
  s.className = `sync ${!v.connected ? "off" : v.syncing ? "busy" : v.problem ? "warn" : ""}`;
  const age = v.lastSync ? `Synced ${ago(v.lastSync, now)}` : "Not synced yet";
  s.querySelector("span")!.textContent = !v.connected ? "Not connected" : v.syncing ? "Syncing…" : v.problem ? `${age}. ${problemText(v.problem)}` : age;
  $("#notice").innerHTML = v.connected ? ""
    : `<div class="notice"><p>Connect the Now hub on the dashboard (Settings) to fill this in.</p><a class="btn primary" href="./">Dashboard</a></div>`;

  $<HTMLButtonElement>("#zoomOut").disabled = zoom === ZOOMS[0];
  $<HTMLButtonElement>("#zoomIn").disabled = zoom === ZOOMS.at(-1);
  const telling = state.view === "timeline" || state.view === "shelves";
  $("#story").setAttribute("aria-label", state.view === "shelves" ? "Shelves" : "Timeline");
  $(".cal-host").classList.toggle("shelving", state.view === "shelves");
  for (const [sel, hide] of [["#cal", telling], ["#story", !telling], ["#zoom", telling], ["#detail", telling], [".legend", telling], ["#totals", !telling]] as const) $(sel).hidden = hide;
  if (telling) { paintStory(win, now, isToday); return; }
  told = "";
  cal.update({ view: state.view === "week" ? "week" : "day", tracks, date: state.day, tz: state.tz, hourHeight: hourHeight() });
}

// ---------------------------------------------------------------- the timeline, and the same day as shelves
/** Finds a row's cover among the movies and books of their own pages. */
function covers(recs: Records) {
  // null while the movies are still unpacking: the page draws again when they're ready
  const d = movieData(recs, () => hub.changed()).data;
  const shelf = { movies: d ? movies(d, recs) : [], books: books(recs) };
  const { y, m, d: day } = dateOfDay(dayWindow(state.day, state.tz, H).start, state.tz);
  const on = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return (r: Row) => coverOf(r, shelf, on);
}
// a cover that doesn't load (offline) leaves the title showing
document.addEventListener("error", (e) => { const t = e.target as HTMLElement; if (t.tagName === "IMG" && t.closest(".cover")) t.remove(); }, true);

/** Which day is drawn, so only another one moves to where it's at. */
let told = "";
const openNotes = new Set<string>();
function paintStory(win: { start: number; end: number }, now: number, isToday: boolean) {
  const recs = hub.view().records;
  const el = $("#story");
  const at = el.scrollTop;
  const rows = story(recs, win.start, win.end, now);
  const along = [...el.querySelectorAll<HTMLElement>(".prints")].map((x) => x.scrollLeft);
  el.innerHTML = state.view === "shelves" ? shelvesHTML(rows, state.tz, openNotes, isToday ? offer(recs, now) : null, covers(recs)) : storyHTML(rows, state.tz, openNotes);
  const key = `${state.view} ${win.start} ${state.tz}`;
  const was = told;
  el.scrollTop = told === key ? at : isToday ? el.scrollHeight : 0;
  // nothing to show yet: the first sync still has to land at the latest
  if (was === key) el.querySelectorAll<HTMLElement>(".prints").forEach((x, i) => { x.scrollLeft = along[i] ?? 0; });
  told = el.querySelector(".story, .shelves") ? key : "";
  const end = Math.min(win.end, now);
  $("#totals").innerHTML = `<h2>Where it went</h2><p class="muted">${dur(loggedTotal(recs, win.start, end))} logged</p>${bars(groupTotals(recs, win.start, end), 0)}`;
}
const opened = $<HTMLDialogElement>("#shot");
opened.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  if (t === opened || t.closest("[data-close]")) return opened.close();
  const off = t.closest<HTMLElement>("[data-off]");
  if (!off) return;
  if (!off.dataset.sure) {
    off.dataset.sure = "1";
    off.textContent = "Yes, take it off";
    opened.querySelector(".fine")!.textContent = "It goes from the shelf on every device. The full photo stays in your Drive if it’s there.";
    return;
  }
  hub.save(takeOff(hub.view().records, off.dataset.off!));
  opened.close();
  hub.sync();
});
$("#story").addEventListener("click", (e) => {
  const pic = (e.target as Element).closest<HTMLElement>("[data-shot]")?.dataset.shot;
  const s = pic && shots(hub.view().records).find((x) => x.id === pic);
  if (s) { opened.innerHTML = openedHTML(s, state.tz); opened.showModal(); return; }
  const id = (e.target as Element).closest<HTMLElement>("[data-note]")?.dataset.note;
  if (!id) return;
  if (!openNotes.delete(id)) openNotes.add(id);
  paint();
  [...document.querySelectorAll<HTMLElement>("[data-note]")].find((b) => b.dataset.note === id)?.focus({ preventScroll: true });
});

function showDetail(b: CalBlock, info: SelectInfo) {
  const tz = state.tz;
  const role = info.track.role;
  const lines: string[] = [];
  lines.push(`<p class="when">${clock(b.start, tz)} – ${clock(b.end, tz)} · ${dur(b.end - b.start)}</p>`);
  const words: Record<string, string> = { running: "On now", done: role === "plan" ? "Done" : "Logged", todo: "Not started", doing: "In progress", paused: "Paused", skipped: "Skipped", unmarked: "Not marked" };
  lines.push(`<p><span class="chipx">${esc(info.track.label || "Block")}</span> <span class="chipx">${esc(words[b.status] ?? b.status)}</span> <span class="chipx">${esc(b.kind)}</span></p>`);
  const l = info.link;
  if (l && role === "actual") {
    lines.push(`<p>Planned as “${esc(l.plan.title)}”, ${clock(l.plan.start, tz)} – ${clock(l.plan.end, tz)} (${dur(l.planMs)}).</p>`);
    lines.push(`<p>Started <b>${esc(startWords(l.startDelta))}</b>; took ${dur(l.actualMs)}${l.actual.length > 1 ? ` over ${l.actual.length} entries` : ""}.</p>`);
  } else if (l && role === "plan") {
    lines.push(`<p>Done ${l.actual.map((a) => `${clock(a.start, tz)} – ${clock(a.end, tz)}`).join(", ")}.</p>`);
    lines.push(`<p>Started <b>${esc(startWords(l.startDelta))}</b>; took ${dur(l.actualMs)} of ${dur(l.planMs)} planned.</p>`);
  } else if (role === "plan") {
    lines.push(`<p class="muted">${b.end <= Date.now() && b.kind !== "buffer" && b.status !== "done" && b.status !== "skipped" ? "Nothing logged for this step." : "Nothing logged for it yet."}</p>`);
  } else if (role === "actual") {
    lines.push(`<p class="muted">Not part of a plan.</p>`);
  }
  $("#detail").innerHTML = `<h2>${b.emoji ? `${esc(b.emoji)} ` : ""}${esc(b.title)}</h2>${lines.join("")}`;
}

// ---------------------------------------------------------------- controls
function go(next: Partial<State>) {
  state = { ...state, ...next };
  writeState(state);
  paint();
}
const step = (n: number) => {
  const start = dayWindow(state.day, state.tz, H).start;
  go({ day: addDays(start, state.view === "week" ? 7 * n : n, state.tz, H) + 6 * 3_600_000 });
};
$("#prev").addEventListener("click", () => step(-1));
$("#next").addEventListener("click", () => step(1));
const zoomBy = (n: number) => {
  zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + n))];
  save("jonodash:calzoom", String(zoom));
  paint();
};
$("#zoomOut").addEventListener("click", () => zoomBy(-1));
$("#zoomIn").addEventListener("click", () => zoomBy(1));
$("#today").addEventListener("click", () => go({ day: Date.now() }));
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]")) b.addEventListener("click", () => go({ view: b.dataset.view as State["view"] }));
$<HTMLSelectElement>("#zone").addEventListener("change", (e) => {
  const tz = (e.target as HTMLSelectElement).value;
  const { y, m, d } = dateOfDay(dayWindow(state.day, state.tz, H).start, state.tz);
  go({ tz, day: instantOfWall(y, m, d, 12, 0, tz) });
});
window.addEventListener("hashchange", () => { state = readState(); paint(); });
$("#sync").addEventListener("click", () => { if (hub.view().connected) hub.sync(); else location.href = "./"; });

hub.subscribe(paint);
paint();
const visible = () => document.visibilityState === "visible";
if (visible()) hub.sync();
document.addEventListener("visibilitychange", () => { if (visible()) hub.sync(); });
window.addEventListener("focus", () => hub.sync());
setInterval(() => { if (visible()) hub.sync(); }, 60_000);
