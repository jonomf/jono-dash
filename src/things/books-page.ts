// The Books page: what you're reading, borrowed, finished and want. Records: docs/things.md.
import { $, hub, start, syncLine } from "../frame.ts";
import { books, byAuthor, loans, readSeries, series, SRC, STAT, type Book, type BookStatus } from "../logic/books.ts";
import { docs, type Obj } from "../logic/docs.ts";
import { freeId } from "../logic/inventory.ts";
import { esc } from "../tiles/registry.ts";
import { chip, closePanel, drop, input, onChange, openPanel, option, put, records, redraw, sure, today } from "./kit.ts";
import { dayWords, daysTo, inDays } from "./words.ts";

const UP = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M7 11v9H4v-9h3Zm0 0 4-8c1.7 0 2.6 1 2.3 2.7L12.8 9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7"/></svg>`;
const DOWN = UP.replace("<svg", `<svg style="transform:rotate(180deg)"`);
let all: Book[] = [], src = "all", q = "", openK = "";
const get = (k: string) => all.find((b) => b.k === k);

// ---------------------------------------------------------------- the page
const cover = (b: Book) => `<span class="po"><span class="ph">${esc(b.t)}</span>${b.cov ? `<img src="https://covers.openlibrary.org/b/id/${Number(b.cov)}-M.jpg" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}${b.r === 1 ? `<span class="mk" title="You liked it">${UP}</span>` : b.r === -1 ? `<span class="mk no" title="You didn’t like it">${DOWN}</span>` : ""}</span>`;
const due = (b: Book) => { const n = daysTo(b.due!, today()); return n < 0 ? "Overdue" : `Due ${inDays(b.due!, today())}`; };
function tile(b: Book): string {
  const st = STAT.find(([s]) => s === b.st)?.[1] ?? "";
  return `<button class="mv" type="button" data-k="${esc(b.k)}">${cover(b)}<span><span class="t">${esc(b.t)}</span>${b.a ? `<span class="m">${esc(b.a)}</span>` : ""}${b.due ? `<span class="w${daysTo(b.due, today()) <= 3 ? " soon" : ""}">${esc(due(b))}</span>` : st || b.src ? `<span class="w off">${esc([st, b.src && SRC[b.src]].filter(Boolean).join(" · "))}</span>` : ""}</span></button>`;
}
const grid = (L: Book[], none: string) => (L.length ? `<div class="pgrid">${L.map(tile).join("")}</div>` : `<p class="muted">${none}</p>`);
function draw() {
  all = books(records());
  const reading = all.filter((b) => b.st === "reading"), out = loans(all), done = all.filter((b) => b.st === "read" || b.st === "dnf"), want = all.filter((b) => b.st === "want" || b.st === "hold");
  $("#lede").textContent = all.length ? [`${all.length} book${all.length > 1 ? "s" : ""}`, reading.length && `${reading.length} in progress`, out.length && `${out.length} on loan`, want.length && `${want.length} you want`].filter(Boolean).join(", ") + "." : "Nothing here yet. Add your first book below.";
  redraw("#reading", grid([...reading, ...out.filter((b) => b.st !== "reading")], "Nothing in progress or on loan right now."));
  redraw("#wanted", grid(want.sort((a, b) => (b.added ?? "").localeCompare(a.added ?? "")), "Your want list is empty."));
  const S = series(all);
  $("#series").hidden = !S.length;
  redraw("#slist", S.map((s) => `<div class="lcard"><h3>${esc(s.name)}</h3><div class="muted">${s.books.filter((b) => b.st === "read").length} of ${s.books.length} finished</div><ol class="slist">${s.books.map((b) => `<li value="${Math.floor(b.n ?? 0) || 1}"><button type="button" class="tt" data-k="${esc(b.k)}">${esc(b.t)}</button> <span class="fine">${esc(STAT.find(([x]) => x === b.st)?.[1] ?? "")}</span></li>`).join("")}</ol></div>`).join(""));
  const srcs = Object.keys(SRC).filter((x) => all.some((b) => b.src === x));
  if (src !== "all" && !srcs.includes(src)) src = "all";
  redraw("#cf", srcs.length ? [["all", "All"] as const, ...srcs.map((x) => [x, SRC[x]] as const)].map(([v, l]) => chip(`data-cf="${v}"`, l, src === v, v === "all" ? all.length : all.filter((b) => b.src === v).length)).join("") : "");
  $("#q").hidden = all.length < 2;
  const w = q.toLowerCase().split(/\s+/).filter(Boolean);
  redraw("#coll", grid(all.filter((b) => (src === "all" || b.src === src) && w.every((x) => [b.t, b.a, b.ser, b.note].join(" ").toLowerCase().includes(x))).sort(byAuthor), all.length ? "Nothing matches." : "No books yet."));
  const said = done.filter((b) => b.r || b.note);
  $("#thought").hidden = !said.length;
  redraw("#said", said.sort((a, b) => (b.on ?? "").localeCompare(a.on ?? "") || (b.r ?? 0) - (a.r ?? 0)).map((b) => `<li><button type="button" class="mv" data-k="${esc(b.k)}" aria-label="${esc(b.t)}">${cover(b).replace("po", "po mini")}</button><div><button type="button" class="tt" data-k="${esc(b.k)}">${esc(b.t)}</button>${b.r === 1 ? ` <span class="v">Liked</span>` : b.r === -1 ? ` <span class="v no">Didn’t like</span>` : ""}<div class="fine">${esc([b.a, b.on && `finished ${dayWords(b.on, today())}`].filter(Boolean).join(" · "))}</div>${b.note ? `<p>${esc(b.note)}</p>` : ""}</div></li>`).join(""));
}

// ---------------------------------------------------------------- one book
const typed = new Map<string, string>();
let typing: ReturnType<typeof setTimeout> | undefined;
function flush() {
  clearTimeout(typing);
  const b = get(openK) as Record<string, unknown> | undefined, change: Obj = {};
  for (const [f, v] of typed) {
    if (!b || (f === "t" && !v)) continue;
    if (f === "ser") Object.assign(change, readSeries(v)); else change[f] = v;
  }
  typed.clear();
  if (Object.keys(change).length) put("books", openK, change);
}
const web = (u?: string) => (/^https:\/\//.test(u ?? "") ? u! : "");
function show(k: string, focus = "") {
  const b = get(k);
  if (!b) return;
  openK = k;
  const f = (id: string, label: string, v: unknown, type = "text", more = "") => input(`f-${id}`, label, v, type, `data-f="${id}" ${more}`);
  openPanel(`${cover(b)}<h2 id="st">${esc(b.t)}</h2><p class="muted">${esc([b.a, b.y].filter(Boolean).join(" · "))}</p>${b.ser ? `<p class="fine">${esc(b.ser)}${b.n ? ` #${b.n}` : ""}</p>` : ""}
    <span class="lb" style="clear:both">Where it stands</span><div class="chips">${STAT.map(([s, l]) => chip(`data-st="${s}"`, l, b.st === s)).join("")}</div>
    <span class="lb">Where is it?</span><div class="chips">${Object.entries(SRC).map(([s, l]) => chip(`data-src="${s}"`, l, b.src === s)).join("")}</div>
    ${f("due", "Due back, if it’s a loan", b.due, "date")}${b.due ? `<button type="button" class="btn" style="margin-top:8px" data-ret="1">It’s back</button>` : ""}
    <span class="lb">Did you like it?</span><div class="cta"><button class="tb" type="button" data-r="1" aria-label="Liked it" aria-pressed="${b.r === 1}">${UP}</button><button class="tb no" type="button" data-r="-1" aria-label="Didn’t like it" aria-pressed="${b.r === -1}">${DOWN}</button></div>
    ${b.st === "read" ? f("on", "Finished on", b.on, "date") : ""}
    <label class="lb" for="f-note">Notes</label><textarea class="field" id="f-note" data-f="note" placeholder="What did you think of it?">${esc(b.note ?? "")}</textarea>
    <details class="kinds" style="margin-top:18px"><summary><span><b>Edit the details</b></span></summary>${f("t", "Title", b.t)}${f("a", "Author", b.a)}${f("ser", "Series, with its number (like “Name #2”)", b.ser ? `${b.ser}${b.n ? ` #${b.n}` : ""}` : "")}</details>
    <p class="fine" id="saved" role="status" style="min-height:1.5em"></p>
    <div class="cta"><a class="btn" href="${esc(web(b.url) || `https://openlibrary.org/search?q=${encodeURIComponent(`${b.t} ${b.a ?? ""}`.trim())}`)}" target="_blank" rel="noopener">${web(b.url) ? "Open it" : "Look it up"}</a><button type="button" class="btn" data-del="1">Remove book</button></div>`, () => { flush(); openK = ""; }, focus);
}

// ---------------------------------------------------------------- adding, with a cover from Open Library
async function lookUp(k: string, t: string, a: string) {
  try {
    const u = `https://openlibrary.org/search.json?limit=1&fields=cover_i,author_name,first_publish_year&title=${encodeURIComponent(t)}${a ? `&author=${encodeURIComponent(a)}` : ""}`;
    const d = (await (await fetch(u, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(15_000) })).json()).docs?.[0], b = get(k);
    if (!d || !b) return;
    const found: Obj = {};
    if (typeof d.cover_i === "number" && !b.cov) found.cov = d.cover_i;
    if (!b.a && typeof d.author_name?.[0] === "string") found.a = d.author_name[0];
    if (!b.y && d.first_publish_year) found.y = String(d.first_publish_year);
    if (Object.keys(found).length) put("books", k, found);
  } catch { /* no cover then: the title stands in for it */ }
}
$("#addf").addEventListener("submit", (e) => {
  e.preventDefault();
  const ti = $<HTMLInputElement>("#at"), ai = $<HTMLInputElement>("#aa"), t = ti.value.trim(), a = ai.value.trim(), as = $<HTMLSelectElement>("#as").value as BookStatus | "loan", where = $<HTMLSelectElement>("#aw").value;
  if (!t) return;
  const ex = all.find((b) => b.t.toLowerCase() === t.toLowerCase() && (!a || !b.a || b.a.toLowerCase() === a.toLowerCase()));
  if (ex) { $("#aok").textContent = `You already have “${ex.t}”.`; return show(ex.k); }
  const k = freeId(`${t} ${a}`, docs(records(), "books")), back = new Date();
  back.setDate(back.getDate() + 21);
  const day = `${back.getFullYear()}-${String(back.getMonth() + 1).padStart(2, "0")}-${String(back.getDate()).padStart(2, "0")}`;
  put("books", k, { t, ...(a ? { a } : {}), st: as === "loan" ? "reading" : as, ...(where ? { src: where } : {}), ...(as === "loan" ? { due: day, src: where || "libby" } : {}), ...(as === "read" ? { on: today() } : {}), added: today() });
  $("#aok").textContent = `Added “${t}”.${as === "loan" ? ` Due ${dayWords(day, today())}; open it to change that.` : ""}`;
  ti.value = ai.value = "";
  ti.focus();
  void lookUp(k, t, a);
});
$("#aw").innerHTML = option("", "Not saying") + Object.entries(SRC).map(([v, l]) => option(v, l)).join("");

document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.cf) { src = d.cf; return draw(); }
  if (d.k) return show(d.k);
  const x = get(openK);
  if (!x) return;
  if (d.del) { if (sure(b, "Tap again to remove it")) { const k = openK; typed.clear(); closePanel(); drop("books", k); } return; }
  const change: Obj | null = d.st ? { st: x.st === d.st ? "" : d.st, ...(d.st === "read" && x.st !== "read" && !x.on ? { on: today() } : {}) }
    : d.src ? { src: x.src === d.src ? "" : d.src } : d.r ? { r: x.r === Number(d.r) ? 0 : Number(d.r) } : d.ret ? { due: "" } : null;
  if (!change) return;
  flush();
  put("books", openK, change);
  show(openK, d.st ? `[data-st="${d.st}"]` : d.src ? `[data-src="${d.src}"]` : d.r ? `[data-r="${d.r}"]` : "#f-due");
});
document.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "q") { q = t.value; return draw(); }
  if (!t.dataset.f || !openK) return;
  typed.set(t.dataset.f, t.value.trim());
  clearTimeout(typing);
  typing = setTimeout(flush, 900);
});
// a cover that doesn't load (offline) leaves the title showing
document.addEventListener("error", (e) => { if ((e.target as HTMLElement).tagName === "IMG") (e.target as HTMLElement).remove(); }, true);

const changed = onChange(["books"], draw);
start(() => { syncLine(hub.view(), Date.now()); changed(); });
