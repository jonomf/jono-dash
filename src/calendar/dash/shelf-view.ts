// The day as shelves: one per activity, holding what it was made of (its emoji, who was there, how it
// felt, what happened along the way), with where it was as a tag under it. The lit part of the board,
// birch in the light look, is how long it lasted. The same rows as the timeline (logic/story.ts).
import { type Cover } from "../../logic/covers.ts";
import { hue, type Row } from "../../logic/story.ts";
import type { Up } from "../../logic/ring.ts";
import { clock, dur } from "../zone.ts";
import { esc } from "../render.ts";
import { prints } from "./shot-view.ts";
import { faces, last, markHTML, symbol } from "./story-view.ts";

/** An activity this long fills its board; a longer one doesn't get a longer board. */
export const FULL_MS = 3 * 3_600_000;
/** How much of the board is lit, in percent: never so little that it can't be seen. */
export const lit = (ms: number) => Math.round(Math.min(1, Math.max(0.08, ms / FULL_MS)) * 100);

/** Things that happened, small, next to the activity: fewer when there are more people. */
const MOST = 4;

const PLANT = `<svg class="plant" viewBox="0 0 80 78" aria-hidden="true"><path class="st" d="M35 62 34.3 56.4 33.4 50.9 31.1 39.7 28.2 28.6 24.6 17.4 22.5 11.9M40 62 40 38 40.1 8.2M45 62 45.6 57.2 47.4 47.7 49.7 38.2 52.7 28.6 56.2 19.1"/><path class="l0" d="M33 51C29 52 25 49 24 45C28 44 33 47 33 51ZM30 34C29 31 32 28 36 27C36 31 33 34 30 34ZM25 17C22 18 19 17 18 14C21 13 24 15 25 17ZM40 44C36 45 32 42 31 39C35 38 39 40 40 44ZM40 26C41 22 45 20 49 21C48 24 44 27 40 26ZM40 8C38 6 38 2 40 -1C42 2 43 6 40 8ZM48 43C45 43 42 40 41 37C45 37 48 39 48 43ZM53 29C54 25 58 23 62 24C60 28 56 30 53 29Z"/><path class="l1" d="M32 45C32 42 36 40 39 39C39 43 36 46 32 45ZM28 29C25 30 21 29 19 26C23 24 27 25 28 29ZM22 12C20 10 19 6 20 3C23 5 24 9 22 12ZM40 38C40 35 43 32 46 32C46 36 43 38 40 38ZM40 20C36 21 33 18 31 15C35 14 39 16 40 20ZM46 52C43 52 40 48 40 44C44 46 47 49 46 52ZM50 38C50 35 54 33 58 33C57 37 53 39 50 38ZM54 24C51 24 47 21 47 18C50 18 54 20 54 24Z"/><path class="l2" d="M31 40C27 40 24 36 23 32C27 32 31 36 31 40ZM26 23C27 20 30 18 34 18C33 21 30 24 26 23ZM40 50C41 47 44 45 48 45C47 48 43 51 40 50ZM40 32C37 33 33 31 31 28C35 27 39 29 40 32ZM40 14C40 11 44 8 48 8C47 12 44 15 40 14ZM47 48C49 44 54 43 57 44C55 48 51 50 47 48ZM51 33C48 33 45 30 45 26C48 27 51 30 51 33ZM56 19C54 16 56 12 58 10C60 13 59 17 56 19Z"/><path class="pot" d="M29 60H51L48 78H32Z"/></svg>`;

/** A cover, over its title: a picture that doesn't load leaves the title showing. */
const coverHTML = (c: Cover) => `<span class="cover ${c.kind}" style="--h:${hue(c.title)}" aria-hidden="true"><span>${esc(c.title)}</span>${c.src ? `<img src="${esc(c.src)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</span>`;

function standing(r: Row, cover: Cover | null, tz: string): string {
  const acts = r.acts.slice(0, 3), felt = last(r.marks);
  const pile = acts.length ? `<span class="combo n${acts.length}">${acts.map((a) => `<i>${symbol(a)}</i>`).join("")}${felt ? `<b>${esc(felt)}</b>` : ""}</span>` : "";
  const did = [...new Set(r.marks.filter((m) => m.event && m.emoji).map((m) => m.emoji))];
  const room = Math.max(1, MOST - Math.max(0, r.people.length - 1) - (cover ? 1 : 0));
  const things = did.length ? `<span class="bits" aria-hidden="true">${did.slice(0, room).map((e) => `<span class="bit">${esc(e)}</span>`).join("")}</span>` : "";
  const plant = r.running && !r.photos.length && r.people.length + did.length + (cover ? 1 : 0) < 4 ? PLANT : "";
  return `<div class="stand${r.photos.length ? " long" : ""}">${pile.replace("<span", '<span aria-hidden="true"')}${faces(r.people, false, cover ? 3 : 5)}${cover ? coverHTML(cover) : ""}${things}${plant}${r.photos.length ? `<span class="prints">${prints(r.photos, tz)}</span>` : ""}</div>`;
}

function shelfHTML(r: Row, tz: string, open: Set<string>, cover: Cover | null): string {
  const marks = r.marks.length ? `<div class="marks">${r.marks.map((m) => markHTML(m, tz, open)).join("")}</div>` : "";
  const ms = r.end - r.start;
  // photos from when nothing was on stand on a bare board
  if (r.kind !== "did" && r.photos.length) return `<li class="shelf">${standing(r, null, tz)}<div class="under"><div class="board"></div><p class="sd">${clock(r.photos[0].ts, tz)}${r.photos[0].words ? ` · ${esc(r.photos[0].words)}` : ""}</p>${marks}</div></li>`;
  if (r.kind === "quiet") return `<li class="shelf bare"><p class="sq">${clock(r.start, tz)} · nothing in particular · ${dur(ms)}</p>${marks}</li>`;
  if (r.kind === "alone") return `<li class="shelf bare">${marks}</li>`;
  // called by a film's or a game's name, all its activities go on the line below
  const names = r.acts.map((a) => a.name);
  const title = cover ? r.name : [r.name, ...names.slice(1)].join(" + ");
  const kind = cover ? names.join(" + ") : names[0] && names[0] !== r.name ? names[0] : "";
  const line = [kind, clock(r.start, tz), dur(ms) + (r.running ? " so far" : ""), r.people.map((p) => p.name).join(", "), r.context ? [r.context.emoji, r.context.name].filter(Boolean).join(" ") : ""].filter(Boolean).join(" · ");
  const place = r.place ? `<span class="at" style="--h:${hue(r.place.name)}">${r.place.emoji ? `<i aria-hidden="true">${esc(r.place.emoji)}</i>` : ""}${esc(r.place.name)}</span>` : "";
  return `<li class="shelf${r.running ? " running" : ""}">${standing(r, cover, tz)}<div class="under"><div class="board" style="--lit:${lit(ms)}%"><i></i></div>
    <div class="sname"><b>${esc(title)}</b>${place}</div><p class="sd">${esc(line)}</p>${marks}</div></li>`;
}

/** `up`: the planned step to show as what's next, on a bare board. */
export function shelvesHTML(rows: Row[], tz: string, open: Set<string> = new Set(), up: Up | null = null, cover: (r: Row) => Cover | null = () => null): string {
  const next = up && up.phase !== "DOING" ? `<li class="shelf bare next"><p class="sq">▸ ${esc(up.title)}${up.line ? ` · ${esc(up.line)}` : ""}</p></li>` : "";
  if (!rows.length) return `${next ? `<ol class="shelves">${next}</ol>` : ""}<div class="shelf-none">${PLANT}<p>Nothing on the shelves this day.</p></div>`;
  return `<ol class="shelves">${rows.map((r) => shelfHTML(r, tz, open, r.kind === "did" ? cover(r) : null)).join("")}${next}</ol>`;
}
