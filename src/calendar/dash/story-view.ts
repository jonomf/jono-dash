// The day's timeline as HTML: emoji in piles, people as overlapping circles, feelings, notes behind "⋯".
import { extraHeight, hue, initials, type Mark, type Row, type Thing } from "../../logic/story.ts";
import { prints } from "./shot-view.ts";
import { clock, dur } from "../zone.ts";
import { esc } from "../render.ts";

export function faces(people: Thing[], small = false, most = 5): string {
  if (!people.length) return "";
  const shown = people.length > most ? people.slice(0, most - 1) : people;
  const more = people.length - shown.length;
  return `<span class="faces${small ? " sm" : ""}" role="img" aria-label="${esc(people.map((p) => p.name).join(", "))}">${shown.map((p) =>
    p.photo ? `<i class="pic" title="${esc(p.name)}"><img src="${esc(p.photo)}" alt=""></i>` : p.emoji ? `<i class="fe" title="${esc(p.name)}">${esc(p.emoji)}</i>` : `<i style="--h:${hue(p.name)}" title="${esc(p.name)}">${esc(initials(p.name))}</i>`).join("")}${more ? `<i class="fe">+${more}</i>` : ""}</span>`;
}

export const symbol = (t: Thing) => esc(t.emoji || [...t.name][0]?.toUpperCase() || "•");
export const last = (marks: Mark[]) => marks.findLast((m) => m.feeling)?.emoji ?? "";

export function pile(acts: Thing[], felt = ""): string {
  return `<span class="pile n${Math.min(3, acts.length)}" aria-hidden="true">${acts.slice(0, 3).map((a) => `<i>${symbol(a)}</i>`).join("")}${felt ? `<b>${esc(felt)}</b>` : ""}</span>`;
}

export function markHTML(m: Mark, tz: string, open: Set<string>): string {
  const on = open.has(m.id);
  const said = `<time>${clock(m.ts, tz)}</time>${m.emoji ? `<span class="me" aria-hidden="true">${esc(m.emoji)}</span>` : ""}${faces(m.people, true)}<span class="mw">${esc(m.words)}${m.words && m.note ? " " : ""}${m.note ? `<span class="mn">${esc(m.note)}</span>` : ""}</span>`;
  if (!m.note) return `<div class="mark${m.event ? " ev" : ""}">${said}</div>`;
  return `<button type="button" class="mark${m.event ? " ev" : ""}${on ? " open" : ""}" data-note="${esc(m.id)}" aria-expanded="${on}">${said}<span class="dots" aria-hidden="true">⋯</span></button>`;
}

function rowHTML(r: Row, tz: string, open: Set<string>): string {
  const marks = r.marks.length ? `<div class="marks">${r.marks.map((m) => markHTML(m, tz, open)).join("")}</div>` : "";
  const shots = r.photos.length ? `<div class="shots">${prints(r.photos, tz)}</div>` : "";
  const time = r.kind === "alone" ? "" : `<time class="t">${clock(r.start, tz)}</time>`;
  if (r.kind !== "did") {
    return `<li class="srow ${r.kind}">${time || "<span class=\"t\"></span>"}<span class="line"></span><div class="sbody">${r.kind === "quiet" ? `<p class="q">nothing in particular · ${dur(r.end - r.start)}</p>` : ""}${shots}${marks}</div></li>`;
  }
  const label = (t: Thing | null) => (t ? esc([t.emoji, t.name].filter(Boolean).join(" ")) : "");
  // a game or a movie by name: which activity it was, too
  const kind = r.acts[0] && r.acts[0].name !== r.name ? esc(r.acts[0].name) : "";
  const details = [kind, dur(r.end - r.start) + (r.running ? " so far" : ""), label(r.place), label(r.context), esc(r.people.map((p) => p.name).join(", "))].filter(Boolean).join(" · ");
  return `<li class="srow did${r.running ? " running" : ""}" style="min-height:${52 + extraHeight(r.end - r.start)}px${r.color ? `;--c:${esc(r.color)}` : ""}">${time}<span class="line"></span>
    <div class="sbody"><div class="shead">${pile(r.acts, last(r.marks))}<div class="sw"><b>${esc([r.name, ...r.acts.slice(1).map((a) => a.name)].join(" + "))}</b><span>${details}</span></div>${faces(r.people)}</div>${shots}${marks}</div></li>`;
}

export function storyHTML(rows: Row[], tz: string, open: Set<string> = new Set()): string {
  return rows.length ? `<ol class="story">${rows.map((r) => rowHTML(r, tz, open)).join("")}</ol>` : `<p class="muted story-none">Nothing logged this day.</p>`;
}

/** The dashboard's small one: the day's piles in a row, opening the timeline. */
export function storyStrip(rows: Row[], tz: string, href: string): string {
  const did = rows.filter((r) => r.kind === "did" || r.marks.some((m) => m.event));
  if (!did.length) return "";
  return `<a class="sstrip" href="${href}" aria-label="Today as a timeline: open it">${did.slice(-14).map((r) => {
    const ev = r.marks.filter((m) => m.event && m.emoji).slice(0, 2).map((m) => `<span class="sev" aria-hidden="true">${esc(m.emoji)}</span>`).join("");
    return `<span class="sitem">${r.kind === "did" ? pile(r.acts, last(r.marks)) : ""}${faces(r.people.slice(0, 3), true)}<small>${clock(r.start, tz)}</small></span>${ev}`;
  }).join("")}</a>`;
}
