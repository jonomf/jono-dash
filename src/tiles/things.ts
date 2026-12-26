// Tiles: Trips (the next travel and what's left to pack), Inventory (spots to confirm) and Books (reading, due, wanted).
import { books, loans } from "../logic/books.ts";
import { inHand, planned, things, toConfirm } from "../logic/inventory.ts";
import { dayKey } from "../logic/movies.ts";
import { current, directions, live, nextLeg, phaseOf, progress, timeText, trips, usual, zoneText, type Todo } from "../logic/trips.ts";
import { dayWords, daysTo, inDays } from "../things/words.ts";
import { esc, type Tile, type TileContext } from "./registry.ts";

const li = (a: string, b = "") => `<li><span class="what">${esc(a)}</span><span class="len">${esc(b)}</span></li>`;
const list = (rows: string[]) => `<ul class="list two-col">${rows.join("")}</ul>`;

export const tripsTile: Tile = {
  id: "trips",
  title: "Trips",
  blurb: "Travel, to-dos and packing",
  size: "normal",
  link: () => ({ href: "./trips.html", label: "Open Trips" }),
  today: (ctx: TileContext) => {
    const all = trips(ctx.records), today = dayKey(new Date(ctx.now)), t = current(all, today);
    if (!t) return `<p class="muted">Add a trip on the Trips page and it shows up here.</p>`;
    const nx = nextLeg(all, ctx.now, ctx.tz), p = phaseOf(t, today), pack = progress(t, usual(ctx.records), p), todo = live<Todo>(t.todo).filter((x) => !x.d).sort((a, b) => (a.o ?? 99) - (b.o ?? 99));
    return `<div class="on"><div><b>${esc(t.name)}</b><span>${esc(t.start ? `${dayWords(t.start, today)}${t.end ? ` to ${dayWords(t.end, today)}` : ""}` : "No dates yet")}</span></div></div>
      ${nx ? `<h3>Next travel <span class="muted">${esc(inDays(nx.leg.dep!, today))}</span></h3>${list([li([nx.leg.title, nx.leg.from && nx.leg.to ? `${nx.leg.from} to ${nx.leg.to}` : ""].filter(Boolean).join(", "), `${dayWords(nx.leg.dep!, today, true)} ${timeText(nx.leg.dep)} ${zoneText(nx.leg.dep, nx.leg.from)}`.trim())])}` : ""}
      ${pack.of ? `<h3>Packing <span class="muted">${esc(directions(t)[p])}</span></h3><div class="bars" style="grid-template-columns:minmax(0,1fr) auto"><span class="trk"><i class="fill" style="width:${(pack.done / pack.of) * 100}%"></i></span><span class="val">${pack.done} of ${pack.of}</span></div>` : ""}
      ${todo.length ? `<h3>To do</h3>${list(todo.slice(0, 3).map((x) => li(x.t)))}` : ""}`;
  },
};

export const inventoryTile: Tile = {
  id: "inventory",
  title: "Inventory",
  blurb: "What you have, and where it is",
  size: "normal",
  link: () => ({ href: "./inventory.html", label: "Open Inventory" }),
  today: (ctx: TileContext) => {
    const all = things(ctx.records), today = dayKey(new Date(ctx.now)), have = all.filter((t) => inHand(t) && t.status !== "unsure");
    if (!all.length) return `<p class="muted">Load your things on the Inventory page and they show up here.</p>`;
    const by = new Map<string, number>();
    for (const t of have) if (t.place) by.set(t.place, (by.get(t.place) ?? 0) + 1);
    const none = have.filter((t) => !t.place).length, old = have.filter((t) => toConfirm(t, today)).length, coming = all.filter((t) => planned(t.status));
    return `<p class="muted">${[`${have.length} things`, none && `${none} with no place noted`, old && `${old} spots to confirm`].filter(Boolean).join(", ")}</p>
      ${by.size ? `<h3>Where things are</h3>${list([...by].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([p, n]) => li(p, String(n))))}` : ""}
      ${coming.length ? `<h3>Coming or considering</h3>${list(coming.slice(0, 3).map((t) => li(t.name, t.status === "coming" ? "on the way" : "")))}` : ""}`;
  },
};

export const booksTile: Tile = {
  id: "books",
  title: "Books",
  blurb: "Reading, on loan and up next",
  size: "normal",
  link: () => ({ href: "./books.html", label: "Open Books" }),
  today: (ctx: TileContext) => {
    const all = books(ctx.records), today = dayKey(new Date(ctx.now));
    if (!all.length) return `<p class="muted">Add a book on the Books page and it shows up here.</p>`;
    const now = [...loans(all), ...all.filter((b) => b.st === "reading" && !b.due)], want = all.filter((b) => b.st === "want" || b.st === "hold");
    return `<p class="muted">${all.length} book${all.length > 1 ? "s" : ""}, ${want.length} you want</p>
      ${now.length ? `<h3>In progress</h3>${list(now.slice(0, 5).map((b) => li(b.t, b.due ? (daysTo(b.due, today) < 0 ? "overdue" : `due ${inDays(b.due, today)}`) : b.a ?? "")))}` : ""}
      ${want.length ? `<h3>Up next</h3>${list(want.slice(0, 3).map((b) => li(b.t, b.a ?? "")))}` : ""}`;
  },
};
