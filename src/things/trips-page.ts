// The Trips page: travel, to-dos and a packing list per trip. Records: docs/things.md.
// Never call a place "home" in anything shown: name it.
import { $, hub, start, syncLine } from "../frame.ts";
import { docs, type Obj } from "../logic/docs.ts";
import { freeId, inHand, placeId, places, things, type Thing } from "../logic/inventory.ts";
import {
  current, directions, during, instant, isDone, isOff, legs, lines, linesFor, live, nextLeg, past, phaseOf, sectionName, timeText, trips, usual, zoneText,
  type Leg, type Line, type Phase, type Todo, type Trip, type Usual,
} from "../logic/trips.ts";
import { esc } from "../tiles/registry.ts";
import { localZone } from "../time.ts";
import { chip, closePanel, drop, emptyText, input, noteLink, onChange, openPanel, option, put, records, redraw, say, sure, today, together } from "./kit.ts";
import { dayWords, inDays } from "./words.ts";

const CHECK = `<span class="bx"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>`;
const BAGS = ["My Backpack", "My Suitcase"];
let all: Trip[] = [], U: Usual, inv = new Map<string, Thing>(), where: string[] = [];
let cur = "", phase: Phase | "" = "";
const folds: Record<string, boolean> = {};
// this device's own choices: the bag things are going into, and whether to show only what's left
const PREF = "jonodash:trips";
const pref = { left: false, bag: "" };
try { Object.assign(pref, JSON.parse(localStorage.getItem(PREF) || "{}")); } catch { /* first visit */ }
const keepPref = () => { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch { /* private mode */ } };
const trip = () => all.find((t) => t.k === cur)!;
const way = () => phase || phaseOf(trip(), today());
const bag = () => pref.bag || BAGS[0];
const newId = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const lineOf = (k: string) => lines(trip(), U).find((l) => l.k === k);
const usable = () => [...inv.values()].filter(inHand);

const isDay = (s?: string): s is string => /^\d{4}-\d\d-\d\d/.test(s ?? "");
const span = (t: Trip) => (isDay(t.start) ? `${dayWords(t.start, today())}${isDay(t.end) && t.end !== t.start ? ` to ${dayWords(t.end, today())}` : ""}` : "No dates yet");
const whenText = (t: Trip) => (during(t, today()) ? "Happening now" : !isDay(t.start) ? "" : past(t, today()) ? `Ended ${inDays((t.end || t.start)!, today())}` : `Starts ${inDays(t.start, today())}`);

function read() {
  const r = records(), th = things(r);
  all = trips(r);
  U = usual(r);
  inv = new Map(th.map((t) => [t.k, t]));
  const m = new Map<string, string>();
  for (const p of [...BAGS, ...places(th, r)]) if (!m.has(placeId(p))) m.set(placeId(p), p);
  where = [...m.values()].sort((a, b) => a.localeCompare(b));
}

// ---------------------------------------------------------------- drawing
function draw() {
  read();
  if (!all.some((t) => t.k === cur)) cur = current(all, today())?.k ?? "";
  $("#empty").hidden = !!all.length;
  if (!all.length) $("#empty").innerHTML = emptyText("trips");
  const nx = nextLeg(all, Date.now(), localZone());
  $("#lede").textContent = nx ? `Next: ${nx.leg.title}${nx.leg.to ? ` to ${nx.leg.to}` : ""}, ${dayWords(nx.leg.dep!, today(), true)}${timeText(nx.leg.dep) ? ` at ${timeText(nx.leg.dep)}` : ""}, ${inDays(nx.leg.dep!, today())}.` : all.length ? "No travel booked yet." : "Nothing here yet.";
  redraw("#trips", [...all.filter((t) => !past(t, today())), ...all.filter((t) => past(t, today())).reverse()].map((t) => `<button type="button" class="tp" data-trip="${esc(t.k)}" aria-pressed="${t.k === cur}"><b>${esc(t.name)}</b><span>${esc([span(t), whenText(t)].filter(Boolean).join(" · "))}</span></button>`).join("") + `<button type="button" class="tp" data-new="1"><b>New trip</b><span>Start a packing list</span></button>`);
  $("#page").hidden = !cur;
  if (cur) { drawTrip(); drawPacking(); }
}
function legCard(l: Leg): string {
  const here = localZone(), gone = instant(l.arr || l.dep, l.arr ? l.to : l.from, here) < Date.now();
  const later = l.arr && l.dep && l.arr.slice(0, 10) !== l.dep.slice(0, 10) ? ` ${dayWords(l.arr, today(), true).split(" ")[0]}` : "";
  const mid = l.type === "stay" ? (l.arr ? `<p class="fine">${esc(`${dayWords(l.dep!, today(), true)} to ${dayWords(l.arr, today(), true)}`)}</p>` : "")
    : l.from || l.to ? `<div class="rt"><div><b>${esc(l.from || "?")}</b><span>${esc(`${timeText(l.dep)} ${zoneText(l.dep, l.from)}`)}</span></div><i></i><div><b>${esc(l.to || "?")}</b><span>${esc(`${timeText(l.arr)} ${zoneText(l.arr, l.to)}${later}`)}</span></div></div>` : "";
  const codes = (l.conf ?? "").split(",").map((c) => c.trim()).filter(Boolean);
  return `<article class="leg${gone ? " past" : ""}"><div class="lt"><b>${esc(l.title)}</b><span>${isDay(l.dep) ? esc(`${dayWords(l.dep, today(), true)}, ${gone ? "done" : inDays(l.dep, today())}`) : ""}</span></div>${mid}${l.note ? `<p class="fine pre">${esc(l.note)}</p>` : ""}
    <div class="cta">${codes.map((c) => `<button type="button" class="btn" data-copy="${esc(c.split(" ").pop()!)}" aria-label="Copy confirmation ${esc(c)}">${esc(c)}</button>`).join("")}<button type="button" class="btn" data-leg="${esc(l.k)}">Edit</button></div></article>`;
}
const tickBox = (attrs: string, on: boolean, body: string) => `<button type="button" class="tick" role="checkbox" aria-checked="${on}" ${attrs}>${CHECK}<span>${body}</span></button>`;
function drawTrip() {
  const t = trip(), todo = live<Todo>(t.todo).sort((a, b) => (a.o ?? 99) - (b.o ?? 99));
  redraw("#trip", `<div class="thead"><div><h2>${esc(t.name)}</h2><p class="muted">${esc([t.to ? `${directions(t).go}${t.back || t.from ? ` → ${t.back || t.from}` : ""}` : "", span(t), whenText(t)].filter(Boolean).join(" · "))}</p></div><button type="button" class="btn" data-edit="1">Edit trip</button></div>
    ${t.note ? `<p class="pre tnote">${esc(t.note)}</p>` : ""}${t.src ? `<p>Obsidian note: ${noteLink(t.src)}</p>` : ""}
    <div class="cols"><div><h3>Travel</h3><div class="legs">${legs(t).map(legCard).join("") || `<p class="muted">No flights or stays added yet.</p>`}</div><button type="button" class="btn" data-leg="">Add travel</button></div>
    <div><h3>To do on this trip</h3><ul class="ticks">${todo.map((x) => `<li class="ln">${tickBox(`data-td="${esc(x.k)}"`, !!x.d, `<span class="nm">${esc(x.t)}</span>`)}<button type="button" class="dots" data-tdx="${esc(x.k)}" aria-label="Remove ${esc(x.t)}">×</button></li>`).join("")}</ul>
      <form class="tadd" id="tdf"><input class="field" type="text" id="tdn" data-keep aria-label="New to-do" placeholder="Add a to-do" autocomplete="off"><button class="btn" type="submit">Add</button></form></div></div>`);
}
function lineRow(l: Line, p: Phase): string {
  const i = l.inv ? inv.get(l.inv) : undefined, d = isDone(l, p);
  return `<li class="ln">${tickBox(`data-ln="${esc(l.k)}"`, d, `<span class="nm">${esc(l.n)}${l.q ? ` <em>× ${esc(l.q)}</em>` : ""}</span>${i ? `<span class="wa">${i.place ? `${d ? "In" : "Last seen:"} ${esc(i.place)}` : "No location in your inventory"}</span>` : ""}`)}<button type="button" class="dots" data-lm="${esc(l.k)}" aria-label="Options for ${esc(l.n)}">⋯</button></li>`;
}
function drawPacking() {
  const t = trip(), p = way(), L = linesFor(lines(t, U), p), on = L.filter((l) => !isOff(l, p)), off = L.filter((l) => isOff(l, p)), n = on.filter((l) => isDone(l, p)).length, dir = directions(t);
  const by = new Map<string, Line[]>();
  for (const l of on) by.set(l.sec, [...(by.get(l.sec) ?? []), l]);
  const secs = [...new Set([...U.secs, ...by.keys()])], sets = Object.entries(U.sets).sort((a, b) => a[1].o - b[1].o);
  const names = sets.filter(([k]) => t.sets[k]).map(([, s]) => s.l).join(", ");
  redraw("#packing", `<div class="thead"><h2>Packing</h2><div class="chips" role="group" aria-label="Direction">${chip(`data-ph="go"`, dir.go, p === "go")}${chip(`data-ph="back"`, dir.back, p === "back")}</div></div>
    <p class="sub">${p === "back" ? esc(`Everything you packed for ${t.to || "your trip"}. Tick each thing as it goes back in a bag, or mark it as staying${t.to ? ` in ${t.to}` : ""}.`) : "Your usual list plus what this kind of trip needs. Tick each thing as you pack it."}</p>
    ${p === "go" && sets.length ? `<details class="kinds" data-s="kinds"${folds.kinds ? " open" : ""}><summary><span><b>Kind of trip:</b> ${esc(names || "just the basics")}</span></summary><div class="chips">${sets.map(([k, s]) => chip(`data-set="${esc(k)}"`, s.l, !!t.sets[k])).join("")}</div></details>` : ""}
    <p class="pcount">${on.length ? `${n} of ${on.length} ${n === on.length ? "done. You’re all packed." : "done"}` : p === "back" ? esc(`Nothing to bring back yet. Things show up here once you tick them under ${dir.go}.`) : "Nothing on this list yet."}</p><div class="pbar"><i style="width:${on.length ? (n / on.length) * 100 : 0}%"></i></div>
    <div class="opts"><label>Inventory things are going into<select class="sel" id="bag">${where.map((x) => option(x, x, x === bag())).join("")}</select></label>${chip(`data-left="1"`, "Only what’s left", pref.left)}</div>
    <div class="psecs">${secs.filter((s) => by.has(s)).map((s) => {
      const a = by.get(s)!, left = a.filter((l) => !isDone(l, p)), show = pref.left ? left : a, key = `${p}:${s}`;
      return show.length ? `<details class="psec" data-s="${esc(key)}"${folds[key] ?? left.length > 0 ? " open" : ""}><summary><b>${esc(sectionName(s, t))}</b><span>${left.length ? `${left.length} left` : "All done"}</span></summary><ul class="ticks">${show.map((l) => lineRow(l, p)).join("")}</ul></details>` : "";
    }).join("")}</div>
    ${off.length ? `<details class="skp" data-s="off:${p}"${folds[`off:${p}`] ? " open" : ""}><summary><span>${p === "back" ? esc(t.to ? `Staying in ${t.to}` : "Staying there") : "Not bringing"} (${off.length})</span></summary><div class="chips">${off.map((l) => `<button type="button" class="chip" data-unskip="${esc(l.k)}" aria-label="Put ${esc(l.n)} back on the list">${esc(l.n)}</button>`).join("")}</div><p class="fine">Tap one to put it back on the list.</p></details>` : ""}
    <form class="addl" id="addl"><label>Add something<input class="field" type="text" id="aln" data-keep list="invl" autocomplete="off" placeholder="Name, or pick from your inventory"></label><label>Section<select class="sel" id="als" data-keep>${[...new Set([...secs, "Extras"])].map((s) => option(s, sectionName(s, t), s === "Extras")).join("")}</select></label><button class="btn primary" type="submit">Add</button>${p === "go" ? `<label class="ckb"><input type="checkbox" id="alu">Add it to your usual list for future trips too</label>` : ""}</form><datalist id="invl">${usable().map((i) => option(i.name, i.name)).join("")}</datalist>`);
}

// ---------------------------------------------------------------- packing: ticks move things in the inventory
function moveThing(id: string, to: string, at = today()) {
  const t = inv.get(id);
  if (!t) return;
  const kept = docs(records(), "places");
  for (const n of [t.place, to]) if (n && !kept[placeId(n)]) put("places", placeId(n), { name: n });
  put("inventory", id, { place: to, placeAt: at });
}
const setLine = (l: Line, change: Obj) => put("trips", cur, { pack: { [l.k]: { n: l.n, sec: l.sec, ...(l.inv ? { inv: l.inv } : {}), ...change } } });
function tick(l: Line) {
  const p = way(), on = !isDone(l, p), was = p === "back" ? "hv" : "pv", t = l.inv ? inv.get(l.inv) : undefined;
  const change: Obj = p === "back" ? { h: on, lv: false } : { p: on, sk: false };
  // ticking puts it in the bag; unticking puts it back where it was, unless it's been moved since
  if (t && on) { change[was] = { place: t.place ?? "", placeAt: t.placeAt ?? "", to: bag() }; moveThing(t.k, bag()); }
  else if (t && l[was]?.to && l[was].to === t.place) moveThing(t.k, l[was].place, l[was].placeAt);
  setLine(l, change);
}
function skip(l: Line, on: boolean) {
  const t = l.inv ? inv.get(l.inv) : undefined;
  if (way() === "back") { if (on && t && trip().stay) moveThing(t.k, trip().stay!); return setLine(l, { lv: on, h: false }); }
  if (on && l.p && t && l.pv?.to && l.pv.to === t.place) moveThing(t.k, l.pv.place, l.pv.placeAt);
  setLine(l, { sk: on, p: false });
}

// ---------------------------------------------------------------- the side panel
const DONE = `<p class="fine" id="saved" role="alert" style="min-height:1.5em"></p>`;
let sheet: { trip?: string; leg?: string; line?: string } = {};
const placeOptions = (cur: string | undefined, none: string) => option("", none, !cur) + [...new Set([...(cur ? [cur] : []), ...where])].map((x) => option(x, x, x === cur)).join("");
function tripPanel(k: string) {
  const t: Partial<Trip> = all.find((x) => x.k === k) ?? {};
  sheet = { trip: k };
  openPanel(`<h2 id="st">${k ? "Edit trip" : "New trip"}</h2><form id="tf">${input("tn", "Name", t.name, "text", "required")}<div class="two"><div>${input("ts", "First day", t.start, "date")}</div><div>${input("te", "Last day", t.end, "date")}</div></div>
    <div class="two"><div>${input("tfr", "Leaving from", t.from, "text", `list="cityl"`)}</div><div>${input("tto", "Going to", t.to, "text", `list="cityl"`)}</div></div>${input("tbk", "Then back to (blank if it’s where you started)", t.back, "text", `list="cityl"`)}<datalist id="cityl">${U.cities.map((c) => option(c, c)).join("")}</datalist>
    <label class="lb" for="tp">If you leave things there, they go to</label><select class="sel full" id="tp">${placeOptions(t.stay, "Don’t change my inventory")}</select>
    <label class="lb" for="tt">Notes</label><textarea class="field" id="tt">${esc(t.note ?? "")}</textarea>${DONE}<div class="cta"><button class="btn primary" type="submit">${k ? "Save" : "Create trip"}</button>${k ? `<button type="button" class="btn" data-deltrip="1">Delete trip</button>` : ""}</div></form>`);
}
function legPanel(k: string) {
  const l: Obj = k ? trip().legs[k] ?? {} : {}, ty = l.type || "flight", at = (v?: string) => (v && !v.includes("T") ? `${v}T12:00` : v);
  sheet = { leg: k };
  openPanel(`<h2 id="st">${k ? "Edit travel" : "Add travel"}</h2><form id="lf"><label class="lb" for="ly">What is it?</label><select class="sel full" id="ly">${option("flight", "Flight", ty === "flight")}${option("stay", "Place to stay", ty === "stay")}${option("other", "Something else", ty === "other")}</select>
    ${input("ln", "Name or flight number", l.title, "text", "required")}<div class="two"><div>${input("lfr", "From (airport code)", l.from)}</div><div>${input("lto", "To", l.to)}</div></div>
    ${input("ld", "Leaves, or check-in (local time there)", at(l.dep), "datetime-local")}${input("la", "Arrives, or check-out (local time there)", at(l.arr), "datetime-local")}
    ${input("lc", "Confirmation (separate several with commas)", l.conf)}<label class="lb" for="lt">Notes</label><textarea class="field" id="lt">${esc(l.note ?? "")}</textarea>
    ${DONE}<div class="cta"><button class="btn primary" type="submit">Save</button>${k ? `<button type="button" class="btn" data-delleg="1">Remove</button>` : ""}</div></form>`);
}
function linePanel(k: string) {
  const l = lineOf(k);
  if (!l) return;
  const p = way(), i = l.inv ? inv.get(l.inv) : undefined, mine = !!U.items[k] && !U.items[k].x;
  const list = [...new Set([...(i ? [i] : []), ...usable()])].sort((a, b) => a.name.localeCompare(b.name));
  sheet = { line: k };
  openPanel(`<h2 id="st">${esc(l.n)}</h2><p class="muted">${i ? (i.place ? `In your inventory, at ${esc(i.place)}` : "In your inventory, no location noted") : "Not linked to your inventory"}</p>
    <p><button type="button" class="btn primary" data-skip="${esc(k)}">${p === "back" ? esc(trip().to ? `It’s staying in ${trip().to}` : "It’s staying there") : "Not bringing it this time"}</button></p>
    <form id="pf">${input("pn", "Name", l.n, "text", "required")}${input("pq", "How many", l.q)}<label class="lb" for="ps">Section</label><select class="sel full" id="ps">${[...new Set([...U.secs, l.sec])].map((s) => option(s, sectionName(s, trip()), s === l.sec)).join("")}</select>
    <label class="lb" for="pi">Inventory thing</label><select class="sel full" id="pi">${option("", "Not linked", !i)}${list.map((x) => option(x.k, x.name, x.k === l.inv)).join("")}</select>
    <label class="ckb"><input type="checkbox" id="pu"${mine ? " checked" : ""}>On your usual list for every trip${l.set && U.sets[l.set] ? ` like this (${esc(U.sets[l.set].l)})` : ""}</label>
    ${DONE}<div class="cta"><button class="btn primary" type="submit">Save</button><button type="button" class="btn" data-rml="${esc(k)}">Remove from this trip</button></div></form>`);
}

// ---------------------------------------------------------------- taps
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.trip) { cur = d.trip; phase = ""; return draw(); }
  if (d.new) return tripPanel("");
  if (d.edit) return tripPanel(cur);
  if (d.leg !== undefined) return legPanel(d.leg);
  if (d.copy) {
    const was = b.textContent;
    (navigator.clipboard ? navigator.clipboard.writeText(d.copy) : Promise.reject()).then(() => { b.textContent = "Copied"; }, () => { b.textContent = `${d.copy} (copy by hand)`; });
    setTimeout(() => { b.textContent = was; }, 1500);
    return;
  }
  if (d.td) return put("trips", cur, { todo: { [d.td]: { d: !trip().todo[d.td].d } } });
  if (d.tdx) return put("trips", cur, { todo: { [d.tdx]: { x: true } } });
  if (d.ph) { phase = d.ph as Phase; return drawPacking(); }
  if (d.left) { pref.left = !pref.left; keepPref(); return drawPacking(); }
  if (d.set) return put("trips", cur, { sets: { [d.set]: !trip().sets[d.set] } });
  if (d.ln) return together(() => tick(lineOf(d.ln!)!));
  if (d.lm) return linePanel(d.lm);
  if (d.unskip) return together(() => skip(lineOf(d.unskip!)!, false));
  if (d.skip) { together(() => skip(lineOf(d.skip!)!, true)); return closePanel(); }
  if (d.rml) { put("trips", cur, { pack: { [d.rml]: { x: true } } }); return closePanel(); }
  if (d.delleg) { put("trips", cur, { legs: { [sheet.leg!]: { x: true } } }); return closePanel(); }
  if (d.deltrip && sure(b, "Tap again to delete it for good")) { const k = cur; closePanel(); cur = ""; drop("trips", k); }
});
document.addEventListener("submit", (e) => {
  const id = (e.target as HTMLElement).id, v = (x: string) => $<HTMLInputElement>(`#${x}`).value.trim();
  if (!["tdf", "tf", "lf", "addl", "pf"].includes(id)) return;
  e.preventDefault();
  if (id === "tdf") {
    const t = v("tdn");
    if (!t) return;
    $<HTMLInputElement>("#tdn").value = "";
    put("trips", cur, { todo: { [newId("t")]: { t, o: 50 + Object.keys(trip().todo).length } } });
    return $("#tdn").focus();
  }
  if (id === "tf") {
    const o = { name: v("tn"), start: v("ts"), end: v("te"), from: v("tfr"), to: v("tto"), back: v("tbk"), stay: v("tp"), note: v("tt") };
    if (o.start && o.end && o.end < o.start) return say("The last day is before the first day.");
    if (sheet.trip) put("trips", sheet.trip, o);
    else { const k = freeId(`${o.start.slice(0, 7)} ${o.name}`, docs(records(), "trips")); cur = k; phase = ""; folds.kinds = true; put("trips", k, o); }
    return closePanel();
  }
  if (id === "lf") {
    const code = (s: string) => (/^[a-z]{3}$/i.test(s) ? s.toUpperCase() : s);
    put("trips", cur, { legs: { [sheet.leg || newId("l")]: { type: v("ly"), title: v("ln"), from: code(v("lfr")), to: code(v("lto")), dep: v("ld"), arr: v("la"), conf: v("lc"), note: v("lt") } } });
    return closePanel();
  }
  if (id === "addl") {
    const n = v("aln");
    if (!n) return;
    const sec = v("als") || "Etc", hit = usable().find((i) => i.name.toLowerCase() === n.toLowerCase()), link = hit ? { inv: hit.k } : {}, k = newId("i"), returning = way() === "back";
    $<HTMLInputElement>("#aln").value = "";
    if (!returning && $<HTMLInputElement>("#alu").checked) put("packing", "usual", { items: { [k]: { n, sec, ...link, o: 800 } } });
    put("trips", cur, { pack: { [k]: { n, sec, ...link, ...(returning ? { p: true, add: true } : {}) } } });
    return $("#aln").focus();
  }
  const k = sheet.line!, o = { n: v("pn"), q: v("pq"), sec: v("ps"), inv: v("pi") }, m = U.items[k], every = $<HTMLInputElement>("#pu").checked;
  put("trips", cur, { pack: { [k]: o } });
  if (every) put("packing", "usual", { items: { [k]: { ...o, o: m?.o ?? 800, x: false } } });
  else if (m && !m.x) put("packing", "usual", { items: { [k]: { x: true } } });
  closePanel();
});
document.addEventListener("change", (e) => { const t = e.target as HTMLSelectElement; if (t.id === "bag") { pref.bag = t.value; keepPref(); } });
document.addEventListener("toggle", (e) => { const d = e.target as HTMLDetailsElement; if (d.dataset?.s) folds[d.dataset.s] = d.open; }, true);

const changed = onChange(["trips", "packing", "inventory", "places", "prefs"], draw);
let was = "";
start(() => { const v = hub.view(); syncLine(v, Date.now()); if (was !== String(v.connected)) { was = String(v.connected); draw(); } changed(); });
