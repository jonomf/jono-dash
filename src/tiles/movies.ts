// Tile: Movies. What's out or ready at the library, and the best ones to watch tonight on services that are on.
import { hubClient } from "../hub/client.ts";
import { daysTo, length, mine, movies, onShelf, score, SERVICES, services, type Movie } from "../logic/movies.ts";
import { movieData } from "../movies/data.ts";
import { esc, type Tile, type TileContext } from "./registry.ts";

const li = (a: string, b: string, c: string) => `<li><span class="when">${esc(a)}</span><span class="what">${esc(b)}</span><span class="len">${esc(c)}</span></li>`;

export const moviesTile: Tile = {
  id: "movies",
  title: "Movies",
  blurb: "What to watch next",
  size: "wide",
  link: () => ({ href: "./movies.html", label: "Open Movies" }),
  today: (ctx: TileContext) => {
    const d = movieData(ctx.records, () => hubClient().changed());
    if (!d.data) return `<p class="muted">${d.state === "loading" ? "Opening your movies…" : "Load your movie list on the Movies page and it shows up here."}</p>`;
    const all = movies(d.data, ctx.records), on = services(d.data, ctx.records), now = new Date(ctx.now);
    const want = all.filter((m) => m.st === "want"), ready = want.filter((m) => m.own || mine(m, on).length);
    const out = all.filter((m) => m.lib === "out").sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
    const due = (m: Movie) => { if (!m.due) return "With you"; const n = daysTo(m.due, now); return n < 0 ? "Overdue" : n === 0 ? "Due today" : `Due in ${n}d`; };
    const lib = [...out.map((m) => li(due(m), m.t, "")), ...all.filter((m) => m.lib === "ready").map((m) => li("Ready", m.t, "")),
      ...all.filter((m) => m.lib === "hold").map((m) => li("On hold", m.t, onShelf(m) ? "on the shelf" : ""))];
    const top = [...ready].sort((a, b) => score(b) - score(a) || a.t.localeCompare(b.t)).slice(0, 5);
    return `<p class="muted">${want.length} to watch, ${ready.length} on something you already have</p>
      ${lib.length ? `<h3>From the library</h3><ul class="list">${lib.slice(0, 5).join("")}</ul>` : ""}
      ${top.length ? `<h3>Best rated, ready to stream</h3><ul class="list">${top.map((m) => li(length(m.f.rt), m.t, m.own ?? SERVICES[mine(m, on)[0]] ?? "")).join("")}</ul>` : ""}`;
  },
};
