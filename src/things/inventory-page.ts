// The Inventory page: what you own, its role, and where it was last seen. Records: docs/things.md.
import { $, hub, start, syncLine } from "../frame.ts";
import { docs } from "../logic/docs.ts";
import { away, dateText, daysSince, freeId, groupOf, inHand, KIND, KINDS, placeId, places, planned, PLURAL, STALE, STATUS, things, toConfirm, worth, type Status, type Thing } from "../logic/inventory.ts";
import { esc } from "../tiles/registry.ts";
import { ICON } from "./icons.ts";
import { chip, closePanel, drop, emptyText, input, noteLink, onChange, openPanel, option, put, records, redraw, sure, today, together } from "./kit.ts";

const ALL = "Everything", NOWHERE = "No place noted";
let all: Thing[] = [], where: string[] = [], group = ALL, kind = "", openK = "";
const opened = new Set<string>();
const get = (k: string) => all.find((t) => t.k === k);
const same = (n: string) => where.find((p) => placeId(p) === placeId(n)) ?? n.trim();

// ---------------------------------------------------------------- saving
/** Remember a place, so it stays on the page after the last thing leaves it. */
function keepPlace(n?: string) { if (n && !docs(records(), "places")[placeId(n)]) put("places", placeId(n), { name: n }); }
const move = (k: string, to: string) => together(() => {
  const p = to && same(to);
  keepPlace(get(k)?.place);
  keepPlace(p);
  if (p) opened.add(p);
  put("inventory", k, { place: p, placeAt: p ? today() : "" });
});
// typed fields are saved after a pause, or right away when anything else happens
const typed = new Map<string, string>();
let typing: ReturnType<typeof setTimeout> | undefined;
function flush() {
  clearTimeout(typing);
  if (!typed.size || !openK) return;
  const t = get(openK) as Record<string, unknown> | undefined, change: Record<string, string> = {};
  for (const [f, v] of typed) if (t && v !== String(t[f] ?? "") && !(f === "name" && !v)) change[f] = v;
  typed.clear();
  if (Object.keys(change).length) put("inventory", openK, change);
}

// ---------------------------------------------------------------- the page
const row = (t: Thing, tag: boolean) => `<button type="button" class="it${planned(t.status) ? " plan" : ""}" data-k="${esc(t.k)}"><span class="gl"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[t.kind ?? "other"] ?? ICON.other}</svg></span><span><b>${esc(t.name)}</b>${t.model ? `<span class="d">${esc(t.model)}</span>` : ""}${t.details ? `<span class="d">${esc(t.details)}</span>` : ""}${tag && t.status !== "have" ? `<span class="tagx${t.status === "unsure" ? " ask" : ""}">${esc(STATUS[t.status])}</span>` : ""}</span></button>`;
const placeOptions = (cur = "") => option("", NOWHERE, !cur) + [...new Set([...(cur ? [cur] : []), ...where])].map((p) => option(p, p, p === cur)).join("") + option("+", "Somewhere new…");

function draw() {
  const r = records();
  all = things(r);
  where = places(all, r);
  $("#empty").hidden = $("#page").hidden = false;
  $("#empty").hidden = !!all.length;
  $("#top").hidden = !all.length;
  if (!all.length) $("#empty").innerHTML = emptyText("inventory");
  const groups = [...new Set(all.map(groupOf))];
  if (group !== ALL && !groups.includes(group)) group = ALL;
  const G = all.filter((t) => group === ALL || groupOf(t) === group), have = G.filter(inHand), certain = have.filter((t) => t.status !== "unsure");
  const old = have.filter((t) => toConfirm(t, today())).length, none = have.filter((t) => !t.place).length, priced = certain.filter(worth);
  $("#lede").textContent = all.length ? "What you have, what it’s for, and where it was last seen." : "Nothing here yet.";
  $("#stats").innerHTML = ([[certain.length, "you have"], [G.filter((t) => planned(t.status)).length, "coming or considering"], [old, "spots to confirm"], [none, "with no place noted"], [have.length - certain.length, "you may not have"],
    [priced.length ? `$${priced.reduce((n, t) => n + worth(t), 0).toLocaleString("en-US", { maximumFractionDigits: 0 })}` : 0, `for ${priced.length} priced`]] as [number | string, string][]).filter(([n], i) => all.length && (!i || n)).map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join("");
  redraw("#groups", groups.length < 2 ? "" : [ALL, ...groups].map((g) => chip(`data-g="${esc(g)}"`, g, g === group)).join(""));

  const slots = new Map<string, Thing[]>();
  for (const t of G) if (t.slot && !away(t.status)) slots.set(t.slot, [...(slots.get(t.slot) ?? []), t]);
  $("#lineup").hidden = !slots.size;
  redraw("#slots", [...slots].map(([s, L]) => `<div class="slot"><h3>${esc(s)}</h3>${L.sort((a, b) => Number(planned(a.status)) - Number(planned(b.status))).map((t) => row(t, t.status !== "active")).join("")}</div>`).join(""));

  const kinds = [...new Set(have.map((t) => t.kind ?? "other"))];
  if (kind && !kinds.includes(kind)) kind = "";
  redraw("#kinds", kinds.length < 2 || group === ALL ? "" : ["", ...kinds].map((k) => chip(`data-kf="${esc(k)}"`, k ? PLURAL[k] ?? KIND[k] ?? k : "All", k === kind)).join(""));
  const at = new Map<string, Thing[]>();
  for (const t of have) if (!kind || (t.kind ?? "other") === kind) { const p = t.place ? same(t.place) : NOWHERE; at.set(p, [...(at.get(p) ?? []), t]); }
  if (group === ALL) for (const p of where) if (!at.has(p)) at.set(p, []);
  redraw("#places", [...at].sort(([a], [b]) => Number(a === NOWHERE) - Number(b === NOWHERE) || a.localeCompare(b)).map(([p, L]) => {
    const by = new Map<string, number>();
    for (const t of L) { const g = (group === ALL ? groupOf(t) : PLURAL[t.kind ?? "other"] ?? KIND[t.kind ?? "other"] ?? "Other").toLowerCase(); by.set(g, (by.get(g) ?? 0) + 1); }
    const check = L.filter((t) => toConfirm(t, today())).length;
    const sub = L.length ? [[...by].map(([g, n]) => `${g} ${n}`).join(", "), check ? `${check} to confirm` : ""].filter(Boolean).join(" · ") : "Nothing here right now";
    return `<details class="place" data-p="${esc(p)}"${opened.has(p) ? " open" : ""}><summary><span><b>${esc(p)}</b><i>${esc(sub[0].toUpperCase() + sub.slice(1))}</i></span><em aria-label="${L.length} thing${L.length === 1 ? "" : "s"}">${L.length}</em></summary><div class="pin">${L.map((t) => {
      const n = daysSince(t.placeAt, today());
      return `<div class="prow">${row(t, true)}<div class="seen">${!t.place ? `<button type="button" class="btn" data-k="${esc(t.k)}" data-to="1">Add a place</button>` : `<span>${n === null ? "Not confirmed yet" : `Confirmed ${esc(dateText(t.placeAt))}`}</span>${n !== null && n <= STALE ? "" : `<button type="button" class="btn" data-ok="${esc(t.k)}">Still there</button>`}`}</div></div>`;
    }).join("") || `<button type="button" class="btn" data-rmp="${esc(p)}">Remove this location</button>`}</div></details>`;
  }).join("") || `<p class="muted">Nothing to show.</p>`);
  paintAll();
  const others = G.filter((t) => away(t.status));
  $("#rest").hidden = !others.length;
  redraw("#others", others.map((t) => `<div class="slot">${row(t, true)}</div>`).join(""));
  const list = (id: string, L: (string | undefined)[]) => { $(id).innerHTML = [...new Set(L.filter((x): x is string => !!x))].map((x) => option(x, x)).join(""); };
  list("#glist", [...groups, ...Object.keys(KINDS)]);
  list("#slist", all.map((t) => t.slot));
  const ap = $<HTMLSelectElement>("#ap"), v = ap.value;
  ap.innerHTML = placeOptions();
  ap.value = v;
  if (ap.selectedIndex < 0) ap.value = "";
}
const folds = () => [...document.querySelectorAll<HTMLDetailsElement>(".place")];
function paintAll() { const d = folds(); $("#openAll").hidden = d.length < 2; $("#openAll").textContent = d.length && d.every((x) => x.open) ? "Close all" : "Open all"; }

// ---------------------------------------------------------------- one thing
function show(k: string, focus = "") {
  const t = get(k);
  if (!t) return;
  openK = k;
  const f = (id: string, label: string, v: unknown, more = "") => input(`f-${id}`, label, v, "text", `data-f="${id}" ${more}`);
  const facts = [["Got it", esc(dateText(t.got))], ["Place confirmed", esc(dateText(t.placeAt))], ["Obsidian note", t.src ? noteLink(t.src) : ""]].filter((x) => x[1]);
  openPanel(`<h2 id="st">${esc(t.name)}</h2><p class="muted">${esc(t.model || KIND[t.kind ?? "other"] || "")}</p>
    ${facts.length ? `<div class="kvs">${facts.map(([a, b]) => `<div><span>${a}</span>${b}</div>`).join("")}</div>` : ""}
    <span class="lb">Status</span><div class="chips">${Object.entries(STATUS).map(([s, l]) => chip(`data-s="${s}"`, l, t.status === s)).join("")}</div>
    <label class="lb" for="f-place">Where is it?</label><select class="sel full" id="f-place">${placeOptions(t.place)}</select>
    <form class="newp" id="newp" hidden><input class="field" type="text" id="f-newp" aria-label="New location" placeholder="Name the new location" autocomplete="off"><button class="btn" type="submit">Save</button></form>
    ${t.place ? `<button type="button" class="btn" style="margin-top:8px" data-ok="${esc(k)}">It’s there now</button>` : ""}
    ${f("slot", "Role in the lineup", t.slot, `list="slist" placeholder="Leave blank if it isn’t in the lineup"`)}
    <span class="lb">Type</span><div class="chips">${(KINDS[groupOf(t)] ?? Object.keys(KIND)).map((x) => chip(`data-kd="${x}"`, KIND[x], (t.kind ?? "other") === x)).join("")}</div>
    ${f("name", "Name", t.name)}${f("group", "Group", t.group, `list="glist"`)}${f("model", "Model", t.model)}${f("details", "Details", t.details)}
    ${f("value", "What it’s worth, in dollars (for insurance)", t.value, `inputmode="decimal"`)}${f("serial", "Serial number", t.serial)}
    <label class="lb" for="f-note">Notes</label><textarea class="field" id="f-note" data-f="note">${esc(t.note ?? "")}</textarea>
    <p class="fine" id="saved" role="status" style="min-height:1.5em"></p>
    <button type="button" class="btn" data-del="1">Remove from inventory</button>`, () => { flush(); openK = ""; }, focus);
}

document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.g) { group = d.g; kind = ""; if (group !== ALL) $<HTMLInputElement>("#ag").value = group; return draw(); }
  if (d.kf !== undefined) { kind = d.kf; return draw(); }
  if (b.id === "openAll") { const L = folds(), on = !L.every((x) => x.open); for (const x of L) x.open = on; return; }
  if (d.rmp) return drop("places", placeId(d.rmp));
  if (d.ok) { flush(); put("inventory", d.ok, { placeAt: today() }); if (openK) show(openK, "#f-place"); return; }
  if (d.k) return show(d.k, d.to ? "#f-place" : "");
  if (!openK) return;
  if (d.s) { flush(); put("inventory", openK, { status: d.s as Status }); return show(openK, `[data-s="${d.s}"]`); }
  if (d.kd) { flush(); put("inventory", openK, { kind: d.kd }); return show(openK, `[data-kd="${d.kd}"]`); }
  if (d.del && sure(b, "Tap again to remove it for good")) { const k = openK, p = get(k)?.place; typed.clear(); closePanel(); keepPlace(p); drop("inventory", k); }
});
document.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (!t.dataset.f || !openK) return;
  typed.set(t.dataset.f, t.value.trim());
  clearTimeout(typing);
  typing = setTimeout(flush, 900);
});
document.addEventListener("toggle", (e) => {
  const d = e.target as HTMLDetailsElement;
  if (d.dataset?.p === undefined) return;
  if (d.open) opened.add(d.dataset.p); else opened.delete(d.dataset.p);
  paintAll();
}, true);
document.addEventListener("change", (e) => {
  const t = e.target as HTMLSelectElement;
  if (t.id === "ap") { $("#apnW").hidden = t.value !== "+"; if (t.value === "+") $("#apn").focus(); }
  if (t.id === "f-place" && openK) {
    $("#newp").hidden = t.value !== "+";
    if (t.value === "+") return $("#f-newp").focus();
    flush();
    move(openK, t.value);
    show(openK, "#f-place");
  }
});
document.addEventListener("submit", (e) => {
  const id = (e.target as HTMLElement).id;
  if (id !== "newp" && id !== "addf") return;
  e.preventDefault();
  if (id === "newp") { const v = $<HTMLInputElement>("#f-newp").value.trim(); if (v && openK) { flush(); move(openK, v); show(openK, "#f-place"); } return; }
  const val = (s: string) => $<HTMLInputElement>(s).value.trim();
  const name = val("#an"), g = val("#ag") || "Gear", pv = val("#ap"), place = pv === "+" ? same(val("#apn")) : pv;
  if (!name) return;
  keepPlace(place);
  if (place) opened.add(place);
  const k = freeId(name, docs(records(), "inventory"));
  put("inventory", k, { name, group: g, kind: (KINDS[g] ?? ["other"])[0], status: "have", ...(place ? { place, placeAt: today() } : {}) });
  $("#aok").textContent = `Added ${name}.`;
  for (const s of ["#an", "#apn", "#ap"]) $<HTMLInputElement>(s).value = "";
  $("#apnW").hidden = true;
  show(k);
});

const changed = onChange(["inventory", "places"], draw);
let was = "";
start(() => { const v = hub.view(); syncLine(v, Date.now()); if (was !== String(v.connected)) { was = String(v.connected); draw(); } changed(); });
