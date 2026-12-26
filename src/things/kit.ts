// What the Trips, Inventory and Books pages share: saving documents, the side panel, note links, loading a things file.
import "../styles/movies.css";
import "../styles/things.css";
import { $, hub } from "../frame.ts";
import { docs, patch, readThings, remove, signature, thingRecords, type Obj, type Out } from "../logic/docs.ts";
import { dayKey } from "../logic/movies.ts";
import { esc } from "../tiles/registry.ts";

export const today = () => dayKey(new Date());
export const records = () => hub.view().records;
export const chip = (attrs: string, label: string, on: boolean, n?: number) => `<button class="chip" type="button" ${attrs} aria-pressed="${on}">${esc(label)}${n === undefined ? "" : ` <small>${n}</small>`}</button>`;
export const option = (v: string, label: string, on = false) => `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(label)}</option>`;
export const input = (id: string, label: string, v: unknown, type = "text", more = "") => `<label class="lb" for="${id}">${label}</label><input class="field" type="${type}" id="${id}" value="${esc(v ?? "")}" autocomplete="off" ${more}>`;

// ---------------------------------------------------------------- saving
let sending: ReturnType<typeof setTimeout> | undefined;
let holding: Out[] | null = null;
/** Several changes saved (and drawn) as one. */
export function together(f: () => void) {
  if (holding) return f();
  holding = [];
  try { f(); } finally { const out = holding; holding = null; if (out.length) send(out); }
}
function send(out: Out[]) {
  if (holding) { holding.push(...out); return; }
  hub.save(out as unknown as Parameters<typeof hub.save>[0]);
  clearTimeout(sending);
  sending = setTimeout(() => hub.sync(), 1500);
}
export const put = (col: string, id: string, change: Obj) => { send(patch(records(), col, id, change)); say("Saved"); };
export const drop = (col: string, id: string) => send(remove(records(), col, id));
export const say = (t: string) => { const e = document.querySelector("#saved"); if (e) e.textContent = t; };

/** Draws only when these collections (or the day) changed: the frame redraws every half minute and on every sync. */
export function onChange(cols: string[], draw: () => void): () => void {
  let was: string | null = null;
  return () => { const now = `${today()}\n${signature(records(), cols)}`; if (now !== was) { was = now; draw(); } };
}

/** Change a part of the page and keep the keyboard focus on the same control. */
export function redraw(sel: string, html: string) {
  const el = $(sel), a = document.activeElement as HTMLInputElement | null, mine = a && el.contains(a);
  const at = mine ? (a.id ? `#${CSS.escape(a.id)}` : [...a.attributes].filter((x) => x.name.startsWith("data-")).map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join("")) : "";
  // what's been typed and not sent yet stays
  const typed = [...el.querySelectorAll<HTMLInputElement>("input[data-keep],select[data-keep]")].map((i) => [i.id, i.value] as const);
  el.innerHTML = html;
  for (const [id, v] of typed) { const i = document.getElementById(id) as HTMLInputElement | null; if (i && v) i.value = v; }
  if (at) el.querySelector<HTMLElement>(at)?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- the side panel
let back: { sel: string } | null = null, before: (() => void) | null = null;
export const isOpen = () => $("#sh").className === "open";
/** `leaving` runs when it closes: save what's been typed. */
export function openPanel(html: string, leaving: (() => void) | null = null, focus = "") {
  const a = document.activeElement as HTMLElement | null, was = isOpen();
  if (!was && a) back = { sel: [...a.attributes].filter((x) => x.name.startsWith("data-")).map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join("") };
  before = leaving;
  const top = was ? $("#sheet").scrollTop : 0;
  $("#sheet").innerHTML = `<button class="btn x" type="button" id="close">Close</button>${html}`;
  $("#sh").className = "open";
  $("#sheet").scrollTop = top;
  setTimeout(() => (focus && document.querySelector<HTMLElement>(focus) || $("#close"))?.focus({ preventScroll: !focus }), was ? 0 : 60);
}
export function closePanel() {
  if (!isOpen()) return;
  const f = before;
  before = null;
  f?.();
  $("#sh").className = "";
  $("#sheet").innerHTML = "";
  if (back?.sel) document.querySelector<HTMLElement>(`main ${back.sel}, .top ${back.sel}`)?.focus({ preventScroll: true });
  back = null;
}
$("#scrim").addEventListener("click", closePanel);
document.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("#close")) closePanel(); });
document.addEventListener("keydown", (e) => {
  if (!isOpen()) return;
  if (e.key === "Escape") return closePanel();
  if (e.key !== "Tab") return;
  const f = [...$("#sheet").querySelectorAll<HTMLElement>("button:not(:disabled),a,input,textarea,select,summary")], a = f[0], z = f[f.length - 1];
  if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
  else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
});
/** A second tap to do something that can't be undone. */
export function sure(b: HTMLElement, ask: string): boolean {
  if (b.dataset.sure) return true;
  b.dataset.sure = "1";
  b.textContent = ask;
  return false;
}

// ---------------------------------------------------------------- notes in Obsidian
export function noteLink(title: string): string {
  const vault = docs(records(), "prefs").obsidian?.vault;
  return `<a href="obsidian://open?${vault ? `vault=${encodeURIComponent(vault)}&` : ""}file=${encodeURIComponent(title)}">${esc(title)}</a>`;
}

// ---------------------------------------------------------------- loading a things file, and what an empty page says
document.addEventListener("change", async (e) => {
  const t = e.target as HTMLInputElement;
  if (t.dataset.things === undefined) return;
  const file = t.files?.[0], msg = $("#fmsg");
  t.value = "";
  if (!file) return;
  try {
    const recs = thingRecords(readThings(await file.text()), records());
    if (recs.length) send(recs);
    msg.textContent = recs.length ? "Loaded." : "You already have everything in that file.";
  } catch (x) { msg.textContent = x instanceof Error ? x.message : "That didn’t load."; }
});
const pick = (cls: string, label: string) => `<label class="loadf ${cls}">${label}<input type="file" data-things accept=".json,application/json"></label>`;
export function emptyText(what: string): string {
  const on = hub.view().connected;
  return `<h2>Bring your ${what} in</h2><p>${on ? "Load your things file once. Trips, packing, inventory and books are all in it, and it goes to your hub, so every connected device gets them." : "Connect the hub if you’ve loaded your things file on another device, or load it here. Until the hub is connected it stays in this browser."}</p>
    <div class="cta">${pick("btn primary", "Choose the file")}${on ? "" : `<a class="btn" href="./#settings">Connect the hub</a>`}</div>`;
}
$("#load").innerHTML = pick("", "Load a things file");
$("#sync").addEventListener("click", () => { if (hub.view().connected) hub.sync(); else location.href = "./#settings"; });
addEventListener("pagehide", () => before?.());
