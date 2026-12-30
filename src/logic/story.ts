// A day as its timeline tells it, the same as the phone's day panel (DayStory.kt in now-widget): oldest
// first, a row for each thing done, and under it what was noted along the way. Pure.
import type { ActRec, EntryRec, LinkRec, MomentRec, MoodRec, Rec, Records, TagRec, TrackerRec } from "../hub/records.ts";
import { photoOf, shots, type Shot } from "./photos.ts";
import { actOf, argbCss, entries, entryName } from "./now.ts";

/** `photo`: a person's picture, when the hub has one (logic/photos.ts). */
export interface Thing { name: string; emoji: string; photo?: string }
/** Something at one moment that didn't change what was on. `feeling`: also shown on its row. */
export interface Mark { id: string; ts: number; emoji: string; words: string; note: string; people: Thing[]; feeling: boolean; event: boolean }
export interface Row {
  id: string; start: number; end: number; running: boolean;
  /** "did"; "quiet" is nothing in particular; "alone" is marks from when nothing was logged */
  kind: "did" | "quiet" | "alone";
  name: string; acts: Thing[]; people: Thing[]; place: Thing | null; context: Thing | null; color?: string; marks: Mark[];
  /** photos he put there, by when each was taken */
  photos: Shot[];
}

/** A quiet stretch shorter than this, with nothing noted in it, isn't worth a row. */
export const QUIET_MS = 15 * 60_000;
const FACES = ["😄", "🙂", "😐", "🙁", "😫"];

const live = <T extends Rec>(r: Records, id: string | null | undefined, k: string): T | undefined => {
  const x = id ? r[id] : undefined;
  return x && !x.del && x.k === k ? (x as T) : undefined;
};
const some = <T>(xs: (T | undefined)[]): T[] => xs.filter((x): x is T => x !== undefined);
const thing = (l: LinkRec): Thing => ({ name: l.title, emoji: l.emoji ?? "" });
/** A person, with their picture if there is one. */
export function person(r: Records, l: LinkRec): Thing {
  const photo = photoOf(r, l.title);
  return photo ? { ...thing(l), photo } : thing(l);
}
/** A copy saved before links were kept has none, until the next sync reads the log again. */
const linksOf = (e: EntryRec): string[] => e.links ?? [];
const actThing = (a: ActRec): Thing => ({ name: a.name, emoji: a.emoji });
const label = (t: { name: string; emoji: string }) => [t.emoji, t.name].filter(Boolean).join(" ");
const people = (r: Records, ids: string[]) => some(ids.map((id) => live<LinkRec>(r, id, "link"))).filter((l) => l.kind === "person").map((l) => person(r, l));

export function mark(r: Records, m: MomentRec): Mark {
  const base = { id: m.id, ts: m.ts, note: m.text.trim(), feeling: false, event: false };
  const refs = (kind: string) => m.refs.filter((x) => x[0] === kind).map((x) => x[1]);
  if (m.kind === "event") {
    const a = actOf(r, refs("activity")[0] ?? "");
    const who = people(r, refs("link"));
    return { ...base, event: true, emoji: a?.emoji || (who.length ? "" : "•"), words: [a?.name, who.map((p) => p.name).join(", ")].filter(Boolean).join(" · "), people: who };
  }
  if (m.tracker !== undefined) {
    const t = live<TrackerRec>(r, m.tracker, "tracker");
    const v = (m.value ?? "").trim();
    if (t?.preset === "contact") {
      // the people garden: "💬 Texted", and who. The same kind of thing as an event.
      const who = people(r, refs("link")), cut = v.indexOf(" ");
      return { ...base, event: true, emoji: cut > 0 ? v.slice(0, cut) : "🌱", words: [cut > 0 ? v.slice(cut + 1).trim() : v, who.map((p) => p.name).join(", ")].filter(Boolean).join(" · "), people: who };
    }
    const amount = typeof m.amount === "number" ? [m.amount, t?.unit].filter((x) => x !== undefined && x !== "").join(" ") : "";
    return { ...base, emoji: t?.emoji ?? "", words: [t?.name || "Tracker", v === "1" ? "" : v, amount].filter(Boolean).join(" · "), people: people(r, refs("link")) };
  }
  const mood = live<MoodRec>(r, m.mood, "mood");
  const tags = some(m.tags.map((id) => live<TagRec>(r, id, "tag"))).map(label);
  return {
    ...base, emoji: mood ? mood.emoji || FACES[mood.level - 1] || "" : "", people: [], feeling: !!mood,
    words: [[mood?.name, ...tags].filter(Boolean).join(", "), m.title.trim()].filter(Boolean).join(" · "),
  };
}

/** The day from `from` to `to`, up to `now`. */
export function story(r: Records, from: number, to: number, now: number): Row[] {
  const list = entries(r).filter((e) => e.start <= now);
  const spans = list.map((e, i) => ({ e, start: Math.max(e.start, from), end: Math.min(list[i + 1]?.start ?? now, to), running: i === list.length - 1 && now < to }))
    .filter((s) => s.end > s.start || (s.running && s.e.start >= from));
  const shown = new Set(spans.map((s) => s.e.id));
  const under = new Map<string, MomentRec[]>();
  const alone: MomentRec[] = [];
  const moments = Object.values(r).filter((x): x is MomentRec => x.k === "moment" && !x.del).filter((m) => m.ts >= from && m.ts < to).sort((a, b) => a.ts - b.ts);
  for (const m of moments) {
    // with the entry it was noted on, else whatever was on at the time
    const id = m.entry && shown.has(m.entry) ? m.entry : spans.findLast((s) => m.ts >= s.start && (m.ts < s.end || s.running))?.e.id;
    if (id) under.set(id, [...(under.get(id) ?? []), m]); else alone.push(m);
  }
  const pics = new Map<string, Shot[]>();
  const loose: Shot[] = [];
  for (const p of shots(r)) {
    if (p.ts < from || p.ts >= to) continue;
    const id = spans.findLast((s) => p.ts >= s.start && (p.ts < s.end || s.running))?.e.id;
    if (id) pics.set(id, [...(pics.get(id) ?? []), p]); else loose.push(p);
  }
  const rows: Row[] = [];
  for (const { e, start, end, running } of spans) {
    const marks = (under.get(e.id) ?? []).map((m) => mark(r, m));
    const quiet = e.act === "idle";
    const photos = pics.get(e.id) ?? [];
    if (quiet && !marks.length && !photos.length && end - start < QUIET_MS) continue;
    rows.push({ photos, id: e.id, start, end, running, kind: quiet ? "quiet" : "did", marks, ...what(r, e) });
  }
  for (const m of alone) {
    rows.push({ id: m.id, start: m.ts, end: m.ts, running: false, kind: "alone", name: "", acts: [], people: [], place: null, context: null, marks: [mark(r, m)], photos: [] });
  }
  for (const p of loose) {
    rows.push({ id: p.id, start: p.ts, end: p.ts, running: false, kind: "alone", name: "", acts: [], people: [], place: null, context: null, marks: [], photos: [p] });
  }
  return rows.sort((a, b) => a.start - b.start);
}

function what(r: Records, e: EntryRec): Pick<Row, "name" | "acts" | "people" | "place" | "context" | "color"> {
  const links = some(linksOf(e).map((id) => live<LinkRec>(r, id, "link")));
  const place = links.find((l) => l.kind === "place");
  const ctx = live<LinkRec>(r, e.ctx, "link");
  return {
    name: entryName(r, e).name, acts: some([e.act, ...e.extras.filter((x) => x !== e.act)].map((id) => actOf(r, id))).map(actThing),
    people: people(r, linksOf(e)), place: place ? thing(place) : null, context: ctx ? thing(ctx) : null, color: argbCss(actOf(r, e.act)?.color),
  };
}

export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]?.toUpperCase() ?? "").join("") || "?";
/** Always the same hue for the same person. */
export const hue = (name: string) => [...name.trim().toLowerCase()].reduce((h, c) => (h * 31 + c.codePointAt(0)!) % 360, 7);
/** How much taller a row is for its length (px). */
export const extraHeight = (ms: number) => Math.min(54, Math.round(Math.sqrt(ms / 60_000) * 3.5));
