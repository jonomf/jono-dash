// The Movies page: what to watch next, library DVDs, what's been seen, lists, services.
// All of it comes from the hub's records (docs/movies.md); changes are saved as `movie` records.
import "../styles/movies.css";
import { $, hub, start, syncLine } from "../frame.ts";
import {
  CARD, changesOf, copies, dayKey, daysTo, FREE, https, keyFor, length, mine, movies, onList, onShelf, others, PREFS_KEY, readFile,
  recId, recordsFor, score, SERVICES, services, SUBS, waiting, type LibStatus, type Movie, type MovieData, type MovieFields,
} from "../logic/movies.ts";
import { esc } from "../tiles/registry.ts";
import { movieData } from "./data.ts";

const GENRE: Record<string, string> = { act: "Action", ani: "Animation", cmy: "Comedy", crm: "Crime", doc: "Documentary", drm: "Drama", eur: "European", fml: "Family", fnt: "Fantasy", hrr: "Horror", hst: "History", msc: "Musical", rma: "Romance", scf: "Sci-fi", spt: "Sport", trl: "Thriller", war: "War", wsn: "Western" };
const UP = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M7 11v9H4v-9h3Zm0 0 4-8c1.7 0 2.6 1 2.3 2.7L12.8 9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.800 20H7"/></svg>`;
const DOWN = UP.replace("<svg", `<svg style="transform:rotate(180deg)"`);
const LIB: Record<string, string> = { want: "On your pickup list", hold: "On hold", ready: "Ready to pick up", out: "You have it" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (s: string) => { const [, m, d] = s.split("-").map(Number); return `${MONTHS[m - 1] ?? ""}${d ? ` ${d}` : ""}`; };

let D: MovieData | null = null;
let all: Movie[] = [], on: string[] = [];
const byKey = (k: string) => all.find((m) => m.k === k);

// ---------------------------------------------------------------- filters, kept in this browser
const FKEY = "jonodash:movies:filters";
const F: Record<string, string> = { who: "any", where: "mine", len: "any", gen: "any", sort: "best" };
try { Object.assign(F, JSON.parse(localStorage.getItem(FKEY) || "{}")); } catch { /* first visit */ }
const keepF = () => { try { localStorage.setItem(FKEY, JSON.stringify(F)); } catch { /* private mode */ } };
let shown = 36, libN = 14, seenN = 48, sfil = "all", sq = "", picked = "", openK = "";

const has = (m: Movie) => !!m.own || mine(m, on).length > 0;
type Opt = [string, string, (m: Movie) => boolean];
const libName = () => D?.list.library?.name ?? "the library";
const WHERE = (): Opt[] => [["mine", "On your services", has], ["card", "Free with library card", (m) => CARD.some((s) => m.f.sv?.[s])],
  ["dvd", `On the shelf at ${libName()}`, (m) => onShelf(m) > 0], ["rent", "To rent", (m) => !!m.f.rent], ["any", "Anywhere", () => true]];
const LEN: Opt[] = [["any", "Any length", () => true], ["100", "Up to 1h 40m", (m) => !!m.f.rt && m.f.rt <= 100], ["120", "Up to 2h", (m) => !!m.f.rt && m.f.rt <= 120], ["long", "Over 2h", (m) => (m.f.rt ?? 0) > 120]];
const WHO = (): Opt[] => [["any", "Your whole list", (m) => m.st === "want"], ["rec", "Friends’ picks", (m) => m.st === "want" && !!m.rec?.length],
  ...Object.entries(D!.list.groups).map(([id, l]): Opt => [id, l, (m) => !!m.for?.includes(id)]), ["again", "Watch again", (m) => m.st === "seen" && !!(m.again || m.fav)]];
const test = (o: Opt[], v: string) => (o.find((x) => x[0] === v) ?? o[0])[2];
const pass = (m: Movie, skip = "") => (skip === "who" || test(WHO(), F.who)(m)) && (skip === "where" || test(WHERE(), F.where)(m))
  && (skip === "len" || test(LEN, F.len)(m)) && (skip === "gen" || F.gen === "any" || !!m.f.g?.includes(F.gen));

// ---------------------------------------------------------------- pieces
const poster = (m: Movie, extra = "", cls = "") => `<span class="po ${cls}"><span class="ph">${esc(m.t)}</span>${m.f.p && /^[\w/.-]+$/.test(m.f.p)
  ? `<img src="https://images.justwatch.com/poster/${m.f.p.replace("/", "/s332/")}.jpg" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}${extra}</span>`;
const mark = (m: Movie) => (m.r === 1 ? `<span class="mk" title="You liked it">${UP}</span>` : m.r === -1 ? `<span class="mk no" title="You didn’t like it">${DOWN}</span>` : "");
function where(m: Movie): string {
  const s = mine(m, on);
  if (m.own) return `You own it on ${m.own}`;
  if (s.length) return SERVICES[s[0]] + (s.length > 1 ? ` +${s.length - 1}` : "");
  return onShelf(m) ? `DVD at ${libName()}` : copies(m) ? `${libName()}, wait for a copy` : "";
}
function tile(m: Movie, seen = false): string {
  const w = where(m), o = others(m, on);
  const off = m.f.rent ? `Rent $${m.f.rent.toFixed(2)}` : o.length ? SERVICES[o[0]] : D!.facts.m[m.k] ? "Not streaming" : "Not looked up yet";
  return `<button class="mv" type="button" data-k="${esc(m.k)}">${poster(m, mark(m))}<span><span class="t">${esc(m.t)}</span><span class="m">${esc([m.y, length(m.f.rt)].filter(Boolean).join(" · "))}</span>${seen ? "" : w ? `<span class="w">${esc(w)}</span>` : `<span class="w off">${esc(off)}</span>`}</span></button>`;
}
const chip = (attrs: string, label: string, pressed: boolean, n?: number) => `<button class="chip" type="button" ${attrs} aria-pressed="${pressed}">${esc(label)}${n === undefined ? "" : ` <small>${n}</small>`}</button>`;
const facts = (m: Movie) => `${esc([m.y, length(m.f.rt), m.f.dir, (m.f.g ?? []).slice(0, 3).map((g) => GENRE[g]).filter(Boolean).join(", ")].filter(Boolean).join(" · "))}${m.f.im || m.f.tm !== undefined
  ? `<br><span class="fine">${[m.f.im && `IMDb ${m.f.im.toFixed(1)}`, m.f.tm !== undefined && `Rotten Tomatoes ${m.f.tm}%`].filter(Boolean).join(" · ")}</span>` : ""}`;
const go = (m: Movie) => { const s = mine(m, on); return s.length ? `<div class="wh">${s.map((x, i) => `<a class="btn${i ? "" : " primary"}" href="${esc(https(m.f.sv![x]))}" target="_blank" rel="noopener">${esc(SERVICES[x])}</a>`).join("")}</div>` : ""; };
/** Change a part of the page and keep the keyboard focus where it was. */
function put(sel: string, html: string) {
  const el = $(sel), a = document.activeElement as HTMLElement | null;
  const at = a && el.contains(a) && a.outerHTML.match(/^<\w+[^>]*?((?: data-[\w]+="[^"]*")+)/)?.[1];
  el.innerHTML = html;
  if (at) el.querySelector<HTMLElement>(at.trim().split(/ (?=data-)/).map((x) => `[${x}]`).join(""))?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- what to watch next
function drawNext() {
  const count = (skip: string, f: (m: Movie) => boolean) => all.filter((m) => pass(m, skip) && f(m)).length;
  const row = (id: string, o: Opt[]) => `<div class="chips" data-row="${id}">${o.map(([v, l, f]) => chip(`data-f="${id}" data-v="${esc(v)}"`, l, F[id] === v, count(id, f))).join("")}</div>`;
  for (const [id, o] of [["who", WHO()], ["where", WHERE()], ["len", LEN]] as [string, Opt[]][]) if (!o.some((x) => x[0] === F[id])) F[id] = o[0][0];
  const gens = Object.entries(GENRE).map(([v, l]) => [v, l, count("gen", (m) => !!m.f.g?.includes(v))] as const).filter((x) => x[2] || x[0] === F.gen).sort((a, b) => a[1].localeCompare(b[1]));
  const left = [...document.querySelectorAll<HTMLElement>("#find .chips")].map((e) => e.scrollLeft);
  put("#find", `<div class="fr"><span>Who for</span>${row("who", WHO())}</div><div class="fr"><span>Where</span>${row("where", WHERE())}</div>
    <div class="fr"><span>Length, kind</span><div class="cta"><select class="sel" data-s="len" aria-label="Length">${LEN.map(([v, l]) => `<option value="${v}"${F.len === v ? " selected" : ""}>${l}</option>`).join("")}</select>
    <select class="sel" data-s="gen" aria-label="Kind of movie"><option value="any">Any kind</option>${gens.map(([v, l, n]) => `<option value="${v}"${F.gen === v ? " selected" : ""}>${l} (${n})</option>`).join("")}</select></div></div>`);
  document.querySelectorAll<HTMLElement>("#find .chips").forEach((e, i) => { e.scrollLeft = left[i] ?? 0; });
  $<HTMLSelectElement>("#sort").value = F.sort;
  const plain = (t: string) => t.replace(/^(the|a|an) /i, "");
  const by: Record<string, (a: Movie, b: Movie) => number> = {
    best: (a, b) => score(b) - score(a), short: (a, b) => (a.f.rt || 999) - (b.f.rt || 999),
    new: (a, b) => (b.y ?? 0) - (a.y ?? 0), old: (a, b) => (a.y ?? 9999) - (b.y ?? 9999), az: (a, b) => plain(a.t).localeCompare(plain(b.t)),
  };
  const L = all.filter((m) => pass(m)).sort((a, b) => (by[F.sort] ?? by.best)(a, b) || a.t.localeCompare(b.t));
  $("#ncount").textContent = L.length ? `${L.length} movie${L.length > 1 ? "s" : ""} to choose from` : "Nothing matches";
  $<HTMLButtonElement>("#pickb").disabled = !L.length;
  put("#ngrid", L.slice(0, shown).map((m) => tile(m)).join("") || `<p class="muted" style="grid-column:1/-1">Try “Anywhere”, any length, or another list.</p>`);
  $("#nmore").innerHTML = L.length > shown ? `<button class="btn" type="button" id="moreb">Show ${Math.min(36, L.length - shown)} more</button>` : "";
  const m = L.find((x) => x.k === picked);
  if (!m) picked = "";
  put("#pick", !m ? "" : `<div class="pick">${poster(m)}<div><h3>${esc(m.t)}</h3><p>${facts(m)}</p>${m.f.cast ? `<p class="fine">${esc(m.f.cast)}</p>` : ""}${m.rec?.length ? `<p>Recommended by ${esc(m.rec.join(", "))}</p>` : ""}${go(m)}<div class="cta"><button class="btn" type="button" data-again="1">Pick another</button><button class="btn" type="button" data-k="${esc(m.k)}">Details</button></div></div></div>`);
}

// ---------------------------------------------------------------- library
const libLine = (m: Movie) => (copies(m) ? `${onShelf(m)} of ${copies(m)} cop${copies(m) === 1 ? "y" : "ies"} on the shelf${waiting(m) ? `, ${waiting(m)} waiting` : ""} · ${[...new Set(m.f.lib!.map((c) => c.f))].join(" and ")}` : `No DVD found at ${libName()}`);
function libBtns(m: Movie): string {
  const st = m.lib || "", base = https(D!.list.library?.base);
  const url = m.f.lib?.length ? `${base}record/${encodeURIComponent(m.f.lib[0].id)}` : `${base}search?searchType=smart&f_FORMAT=DVD%7CBLURAY&query=${encodeURIComponent(m.t)}`;
  const link = base ? `<a class="btn${st === "want" || !st ? " primary" : ""}" href="${esc(url)}" target="_blank" rel="noopener">${st === "hold" || st === "ready" || st === "out" ? `Open at ${esc(libName())}` : m.f.lib?.length ? `Place a hold at ${esc(libName())}` : `Search ${esc(libName())}`}</a>` : "";
  const [to, label] = ({ "": ["want", "Add to your pickup list"], want: ["hold", "Hold placed"], hold: ["ready", "It’s ready"], ready: ["out", "Picked it up"], out: ["", "Returned it"] } as Record<string, [string, string]>)[st];
  const b = (v: string, l: string) => `<button class="btn" type="button" data-lib="${v}" data-lk="${esc(m.k)}">${l}</button>`;
  return link + b(to, label) + (st && st !== "out" ? b("", "Remove") : "");
}
function dueText(m: Movie): string {
  if (m.lib !== "out") return esc(libLine(m));
  if (!m.due) return "With you. Open it to set the due date.";
  const n = daysTo(m.due, new Date());
  return `<b class="${n <= 3 ? "late" : ""}">Due ${esc(day(m.due))}</b> · ${n > 0 ? `in ${n} day${n > 1 ? "s" : ""}` : n === 0 ? "today" : "overdue"}`;
}
function drawLib() {
  let h = "";
  for (const [st, l] of [["out", "With you now"], ["ready", "Ready to pick up"], ["hold", "On hold"], ["want", "Your pickup list"]]) {
    const L = all.filter((m) => m.lib === st).sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
    if (L.length) h += `<div class="lsec"><h3>${l}</h3>${L.map((m) => `<div class="lrow"><button class="mv" type="button" data-k="${esc(m.k)}" aria-label="${esc(m.t)}">${poster(m, "", "mini")}</button><div><button class="tt" type="button" data-k="${esc(m.k)}">${esc(m.t)}</button><div class="m">${dueText(m)}</div></div><div class="cta">${libBtns(m)}</div></div>`).join("")}</div>`;
  }
  if (!h) h = `<p class="muted" style="margin-bottom:18px">Nothing marked yet. Open a movie below, place the hold, then mark it here.</p>`;
  const best = all.filter((m) => m.st === "want" && !m.lib && onShelf(m) && !has(m)).sort((a, b) => score(b) - score(a));
  if (best.length) h += `<h3>On the shelf, and not on your services</h3><p class="fine" style="margin-bottom:12px">The ones a DVD is worth it for: ${best.length} of them, best rated first.</p><div class="pgrid">${best.slice(0, libN).map((m) => tile(m)).join("")}</div>${best.length > libN ? `<div class="more"><button class="btn" type="button" id="libmore">Show more</button></div>` : ""}`;
  const holds = https(D!.list.library?.holds);
  put("#lib", (holds ? `<p class="holds"><a class="btn" href="${esc(holds)}" target="_blank" rel="noopener">Your holds at ${esc(libName())}</a></p>` : "") + h);
}

// ---------------------------------------------------------------- seen
function drawSeen() {
  const A = all.filter((m) => m.st === "seen");
  const people = new Map<string, number>();
  for (const m of A) for (const w of m.with ?? []) people.set(w, (people.get(w) ?? 0) + 1);
  const FL: Opt[] = [["all", "All", () => true], ["up", "Liked", (m) => m.r === 1], ["down", "Didn’t like", (m) => m.r === -1], ["fav", "Favorites", (m) => !!m.fav], ["note", "With notes", (m) => !!m.note],
    ...[...people].filter((x) => x[1] >= 3).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([w]): Opt => [`p:${w}`, `With ${w}`, (m) => !!m.with?.includes(w)]), ["unr", "Not rated yet", (m) => !m.r]];
  if (!FL.some((x) => x[0] === sfil)) sfil = "all";
  put("#sf", FL.map(([v, l, f]) => chip(`data-sf="${esc(v)}"`, l, sfil === v, A.filter(f).length)).join(""));
  const q = sq.trim().toLowerCase();
  const L = A.filter(test(FL, sfil)).filter((m) => !q || [m.t, m.note, m.f.dir, m.f.cast, m.y, ...(m.with ?? []), ...(m.rec ?? [])].join(" ").toLowerCase().includes(q));
  const dated = L.filter((m) => m.on).sort((a, b) => b.on!.localeCompare(a.on!)), rest = L.filter((m) => !m.on).sort((a, b) => (a.o ?? 9999) - (b.o ?? 9999) || (b.y ?? 0) - (a.y ?? 0));
  let h = "", yr = "";
  for (const m of dated) {
    const y = m.on!.slice(0, 4);
    if (y !== yr) { h += `${yr ? "</ul>" : ""}<h3 style="margin-top:22px">${esc(y)}</h3><ul class="log">`; yr = y; }
    h += `<li><div class="d">${esc(day(m.on!))}</div><button class="mv" type="button" data-k="${esc(m.k)}" aria-label="${esc(m.t)}">${poster(m, "", "mini")}</button><div><button class="tt" type="button" data-k="${esc(m.k)}">${esc(m.t)}</button>${m.r === 1 ? ` <span class="v">Liked</span>` : m.r === -1 ? ` <span class="v no">Didn’t like</span>` : ""}${m.with?.length ? `<div class="fine">With ${esc(m.with.join(", "))}</div>` : ""}${m.note ? `<p>${esc(m.note)}</p>` : ""}</div></li>`;
  }
  if (yr) h += "</ul>";
  if (rest.length) h += `<h3 style="margin-top:28px">${dated.length ? "No date noted" : "Seen"} (${rest.length})</h3><div class="pgrid">${rest.slice(0, seenN).map((m) => tile(m, true)).join("")}</div>${rest.length > seenN ? `<div class="more"><button class="btn" type="button" id="seenmore">Show all ${rest.length}</button></div>` : ""}`;
  put("#slog", h || `<p class="muted">Nothing matches.</p>`);
}

// ---------------------------------------------------------------- lists, services
const opened = new Set<string>();
function drawLists() {
  put("#lgrid", D!.list.lists.map((l) => {
    const L = onList(all, l), nth = (m: Movie) => m.nth?.[l], named = (m: Movie) => `${nth(m) ? `${nth(m)}. ` : ""}${m.t}`;
    const nx = L.filter((m) => m.st === "want" && has(m)).sort((a, b) => score(b) - score(a))[0];
    return `<div class="lcard"><h3>${esc(l)}</h3><div class="muted">${L.filter((m) => m.st === "seen").length} of ${L.length} seen</div><div class="blocks">${L.map((m) => `<button type="button" class="${m.st === "seen" ? "y" : ""}" data-k="${esc(m.k)}" title="${esc(named(m))} (${m.y})" aria-label="${esc(named(m))}, ${m.y}, ${m.st === "seen" ? "seen" : "not yet"}"></button>`).join("")}</div>${nx ? `<div>Best one you can stream now: <b>${esc(nx.t)}</b>, ${esc(where(nx))}</div>` : ""}
      <details class="ticks" data-l="${esc(l)}"${opened.has(l) ? " open" : ""}><summary>Tick off what you’ve seen</summary><ul>${L.map((m) => `<li><button type="button" class="tick" role="checkbox" aria-checked="${m.st === "seen"}" data-tick="${esc(m.k)}"><i></i><span>${esc(named(m))} <small>${m.y ?? ""}</small></span></button></li>`).join("")}</ul></details></div>`;
  }).join(""));
  $("#lists").hidden = !D!.list.lists.length;
}
function drawServices() {
  const want = all.filter((m) => m.st === "want");
  put("#svcs", ([["Subscriptions", SUBS], ["Free with your library card", CARD], ["Free with ads", FREE]] as [string, string[]][]).map(([g, ss]) =>
    `<b>${g}</b><div class="chips">${ss.map((s) => chip(`data-svc="${s}"`, SERVICES[s], on.includes(s), want.filter((m) => m.f.sv?.[s]).length)).join("")}</div>`).join("") + `<p class="fine">The number is how many movies on your to-watch list each one has.</p>`);
}

// ---------------------------------------------------------------- one movie
// Typed fields don't redraw the panel: a redraw while one loses focus would swallow the click that took it.
let drawn = "", from = "";
const sig = ({ note: _n, with: _w, on: _o, due: _d, at: _a, ...rest }: Movie) => JSON.stringify([rest, on]);
function drawSheet(keep = false) {
  const m = byKey(openK);
  if (!m) { if (openK) close(); return; }
  if (keep && sig(m) === drawn) return;
  drawn = sig(m);
  const o = others(m, on), jw = `https://www.justwatch.com${/^\/[\w/-]+$/.test(m.f.jw ?? "") ? m.f.jw : `/us/search?q=${encodeURIComponent(m.t)}`}`;
  const tog = (id: string, l: string, p: boolean) => chip(`data-tog="${id}"`, l, p);
  put("#sheet", `<button class="btn x" type="button" id="close">Close</button>${poster(m)}<h2 id="st">${esc(m.t)}</h2><div class="muted">${facts(m)}</div>${m.f.cast ? `<p class="fine" style="margin-top:6px">${esc(m.f.cast)}</p>` : ""}${m.rec?.length ? `<p style="margin-top:8px">Recommended by <b>${esc(m.rec.join(", "))}</b></p>` : ""}
    <span class="lb" style="clear:both">Where to watch</span>${m.own ? `<p>You own it on ${esc(m.own)}.</p>` : ""}${go(m) || (m.own ? "" : "<p>Not on your services right now.</p>")}
    <p class="fine">${esc([o.length && `Also on ${o.map((s) => SERVICES[s]).join(", ")}`, m.f.rent && `Rent from $${m.f.rent.toFixed(2)}`].filter(Boolean).join(" · "))}</p><p><a href="${esc(jw)}" target="_blank" rel="noopener">See it on JustWatch</a></p>
    <div class="box"><b>At ${esc(libName())}</b>${m.lib ? ` · ${LIB[m.lib]}` : ""}<br>${esc(libLine(m))}<div class="cta" style="margin-top:10px">${libBtns(m)}</div>${m.lib === "out" ? `<label class="lb" for="mdue">Due back</label><input class="field" type="date" id="mdue" value="${esc(m.due ?? "")}">` : ""}</div>
    <span class="lb">Have you seen it?</span><div class="chips">${chip(`data-st="want"`, "To watch", m.st === "want")}${chip(`data-st="seen"`, "Seen", m.st === "seen")}${m.st === "seen" ? tog("again", "Watch again", !!m.again) + tog("fav", "Favorite", !!m.fav) : ""}</div>
    ${m.st === "seen" ? `<span class="lb">Did you like it?</span><div class="cta"><button class="tb" type="button" data-r="1" aria-label="Liked it" aria-pressed="${m.r === 1}">${UP}</button><button class="tb no" type="button" data-r="-1" aria-label="Didn’t like it" aria-pressed="${m.r === -1}">${DOWN}</button></div>
    <div class="two"><div><label class="lb" for="md">When</label><input class="field" type="date" id="md" value="${/^\d{4}-\d\d-\d\d$/.test(m.on ?? "") ? m.on : ""}"></div><div><label class="lb" for="mw">Who with</label><input class="field" type="text" id="mw" value="${esc((m.with ?? []).join(", "))}" autocomplete="off"></div></div>` : ""}
    <label class="lb" for="nt">Notes</label><textarea class="field" id="nt" placeholder="${m.st === "seen" ? "What did you think of it?" : "Why it’s on the list"}">${esc(m.note ?? "")}</textarea><div class="fine" id="saved" role="status" style="min-height:1.5em"></div>
    ${Object.keys(D!.list.groups).length ? `<span class="lb">Save it for watching</span><div class="chips">${Object.entries(D!.list.groups).map(([v, l]) => chip(`data-for="${esc(v)}"`, l, !!m.for?.includes(v))).join("")}</div>` : ""}
    ${m.lists?.length ? `<p class="fine" style="margin-top:14px">On ${esc(m.lists.join(", "))}</p>` : ""}${m.src ? `<p style="margin-top:10px"><span class="fine">Your note</span><br><a href="obsidian://open?${D!.list.vault ? `vault=${encodeURIComponent(D!.list.vault)}&` : ""}file=${encodeURIComponent(m.src)}">${esc(m.src)}</a></p>` : ""}
    <p style="margin-top:20px"><button class="btn" type="button" data-gone="1">Take it off your lists</button></p>`);
}
function open(k: string) {
  if (!openK) from = k;
  openK = k;
  drawSheet();
  $("#sh").className = "open";
  $("#sheet").scrollTop = 0;
  setTimeout(() => $("#close")?.focus({ preventScroll: true }), 60);
}
function close() {
  flush();
  openK = "";
  $("#sh").className = "";
  [...document.querySelectorAll<HTMLElement>("main [data-k]")].find((x) => x.dataset.k === from)?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- saving
const say = (t: string) => { const e = document.querySelector("#saved") ?? document.querySelector("#aok"); if (e) e.textContent = t; };
function save(k: string, patch: Partial<MovieFields> & Record<string, unknown>) {
  const m = byKey(k);
  const c = { ...(m ? { t: m.t, y: m.y } : {}), ...changesOf(hub.view().records, k), ...patch, at: new Date().toISOString() };
  hub.save([{ k: "movie", id: recId(k), c }]);
  say(hub.view().connected ? "Saved" : "Saved in this browser");
  sendSoon();
}
let sending: ReturnType<typeof setTimeout> | undefined;
function sendSoon() { clearTimeout(sending); sending = setTimeout(() => hub.sync(), 1500); }
// notes are saved after a pause, or right away when anything else happens
let pend: { k: string; note: string } | null = null, typing: ReturnType<typeof setTimeout> | undefined;
function flush() { clearTimeout(typing); if (pend) { const p = pend; pend = null; save(p.k, { note: p.note }); } }

async function load(input: HTMLInputElement) {
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  const msg = $("#fmsg");
  try {
    msg.textContent = "Loading…";
    const f = readFile(await file.text());
    hub.save((await recordsFor(f, hub.view().records, Date.now())) as Parameters<typeof hub.save>[0]);
    msg.textContent = `Loaded ${Object.keys(f.list.movies).length} movies.`;
    hub.sync();
  } catch (e) { msg.textContent = e instanceof Error ? e.message : "That didn’t load."; }
  const el = document.querySelector("#emsg");
  if (el) el.textContent = msg.textContent;
}

// ---------------------------------------------------------------- drawing it all
let last = "";
function render() {
  const v = hub.view();
  syncLine(v, Date.now());
  const r = movieData(v.records, () => hub.changed());
  D = r.data;
  $("#page").hidden = $("#secs").hidden = !D;
  $("#empty").hidden = !!D || r.state === "loading";
  if (!D) {
    last = "";
    $("#lede").textContent = r.state === "loading" ? "Opening your movies…" : "Nothing loaded yet";
    const h = r.state === "broken" ? `<h2>That list couldn’t be opened</h2><p>Load your movies file again.</p>`
      : `<h2>Bring your movies in</h2><p>${v.connected ? "Load your movies file once. It goes to your hub, so every device connected to it has the list." : "Load your movies file here, or connect the hub if you’ve already loaded it on another device. Until the hub is connected, the list stays in this browser."}</p>`;
    if ($("#empty").dataset.h !== h) {
      $("#empty").dataset.h = h;
      $("#empty").innerHTML = `${h}<div class="cta" style="margin-top:16px"><label class="btn primary loadf">Choose the file<input type="file" data-file accept=".json,application/json"></label>${v.connected ? "" : `<a class="btn" href="./#settings">Connect the hub</a>`}</div><p class="fine" id="emsg" role="status" style="margin-top:12px"></p>`;
    }
    return;
  }
  // the frame redraws every half minute and on every sync: only touch the page when the movies changed
  const now = JSON.stringify([D.list.asof, D.facts.asof, dayKey(new Date()), Object.values(v.records).filter((x) => x.k === "movie" || x.k === "movies").map((x) => [x.id, x.v, x.dev])]);
  if (now === last) return;
  last = now;
  all = movies(D, v.records);
  on = services(D, v.records);
  const want = all.filter((m) => m.st === "want");
  $("#lede").textContent = `${want.length} to watch, ${want.filter(has).length} of them on something you already have. ${all.length - want.length} seen.`;
  $("#foot").innerHTML = `<p>${D.list.asof ? `Your list was filled in on ${esc(day(D.list.asof))}. ` : ""}${D.facts.asof ? `Streaming (JustWatch) and library copies were checked on ${esc(day(D.facts.asof))}; they move around, so the service itself has the last word.` : ""}</p>${(D.list.links ?? []).filter((l) => https(l.u)).map((l) => `<a href="${esc(l.u)}" target="_blank" rel="noopener">${esc(l.t)}</a>`).join(" · ")}`;
  drawNext(); drawLib(); drawSeen(); drawLists(); drawServices();
  if (openK) drawSheet(true);
}

// ---------------------------------------------------------------- taps and typing
document.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest("button");
  if (!t || !D) return;
  const d = t.dataset;
  if (t.id === "close") return close();
  if (d.f) { F[d.f] = d.v!; shown = 36; keepF(); return drawNext(); }
  if (d.sf) { sfil = d.sf; seenN = 48; return drawSeen(); }
  if (t.id === "moreb") { shown += 36; return drawNext(); }
  if (t.id === "libmore") { libN += 28; return drawLib(); }
  if (t.id === "seenmore") { seenN = 9999; return drawSeen(); }
  if (t.id === "pickb" || d.again) {
    const L = all.filter((m) => pass(m)), other = L.filter((m) => m.k !== picked), from = other.length ? other : L;
    if (from.length) picked = from[Math.floor(Math.random() * from.length)].k;
    drawNext();
    if (!d.again) $("#pick").scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
    return;
  }
  if (d.tick) { flush(); return save(d.tick, { st: byKey(d.tick)?.st === "seen" ? "want" : "seen" }); }
  if (d.svc) {
    const s = new Set(on);
    if (!s.delete(d.svc)) s.add(d.svc);
    hub.save([{ k: "movie", id: recId(PREFS_KEY), c: { on: [...s], at: new Date().toISOString() } }]);
    return sendSoon();
  }
  if (d.lk !== undefined && d.lib !== undefined) {
    flush();
    const due = new Date();
    due.setDate(due.getDate() + 21);
    return save(d.lk, { lib: d.lib as LibStatus, due: d.lib === "out" ? dayKey(due) : "" });
  }
  if (d.k) return open(d.k);
  if (!openK) return;
  flush();
  const m = byKey(openK)!;
  if (d.st) save(openK, { st: d.st as "want" | "seen" });
  else if (d.tog === "again") save(openK, { again: m.again ? 0 : 1 });
  else if (d.tog === "fav") save(openK, { fav: m.fav ? 0 : 1 });
  else if (d.r) save(openK, { r: m.r === Number(d.r) ? 0 : Number(d.r) });
  else if (d.for) { const s = new Set(m.for ?? []); if (!s.delete(d.for)) s.add(d.for); save(openK, { for: [...s] }); }
  else if (d.gone) { const k = openK; close(); save(k, { st: "gone", lib: "" }); }
});
document.addEventListener("toggle", (e) => { const t = e.target as HTMLDetailsElement, l = t.dataset?.l; if (l) { if (t.open) opened.add(l); else opened.delete(l); } }, true);
document.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "file" || t.dataset.file !== undefined) return void load(t);
  if (!D) return;
  if (t.dataset.s) { F[t.dataset.s] = t.value; shown = 36; keepF(); return drawNext(); }
  if (t.id === "sort") { F.sort = t.value; keepF(); return drawNext(); }
  if (!openK) return;
  flush();
  if (t.id === "md") save(openK, { on: t.value });
  if (t.id === "mdue") save(openK, { due: t.value });
  if (t.id === "mw") save(openK, { with: t.value.split(",").map((s) => s.trim()).filter(Boolean) });
});
document.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "sq") { sq = t.value; seenN = 48; return drawSeen(); }
  if (t.id === "nt" && openK) { pend = { k: openK, note: t.value }; say("…"); clearTimeout(typing); typing = setTimeout(flush, 900); }
});
// a poster that doesn't load (offline) leaves the title showing
document.addEventListener("error", (e) => { if ((e.target as HTMLElement).tagName === "IMG") (e.target as HTMLElement).remove(); }, true);
$("#scrim").addEventListener("click", close);
document.addEventListener("keydown", (e) => {
  if (!openK) return;
  if (e.key === "Escape") return close();
  if (e.key !== "Tab") return;
  const f = [...$("#sheet").querySelectorAll<HTMLElement>("button,a,input,textarea")], a = f[0], z = f[f.length - 1];
  if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
  else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
});
let as: "want" | "seen" = "want";
$("#addf").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-as]"); if (b) as = b.dataset.as as typeof as; });
$("#addf").addEventListener("submit", (e) => {
  e.preventDefault();
  const ti = $<HTMLInputElement>("#at"), yi = $<HTMLInputElement>("#ay"), t = ti.value.trim(), y = Number(yi.value) || null;
  if (!D || !t) return;
  const ex = all.find((m) => m.t.toLowerCase() === t.toLowerCase() && (!y || m.y === y));
  if (ex) { open(ex.k); $("#aok").textContent = `“${ex.t}” is already on your list.`; return; }
  const k = keyFor(t, y);
  save(k, { t, y, st: as, ...(as === "seen" ? { on: dayKey(new Date()) } : {}) });
  $("#aok").textContent = `Added “${t}”.`;
  ti.value = yi.value = "";
  if (as === "seen") open(k);
});
$("#sync").addEventListener("click", () => { if (hub.view().connected) hub.sync(); else location.href = "./#settings"; });
addEventListener("pagehide", flush);

start(render);
