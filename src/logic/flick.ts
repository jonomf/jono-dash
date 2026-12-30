// Flick on the web: what its five zones show, what's on their rings, and what its boxes write. Pure.
// The phone's counterparts are Landscape.kt, Wheels.kt and Zones.kt in flick-widget; change both together.
import type { ActRec, EntryRec, LinkRec, MomentRec, MoodRec, Rec, Records, TagRec } from "../hub/records.ts";
import { MIN, DAY, dayStart, wallOf } from "../time.ts";
import { entryRec, type Ids, type Out } from "./doing.ts";
import { docId, docs } from "./docs.ts";
import { actOf } from "./now.ts";
import { actSlot, buildRing, FEEL_SLOTS, FACE_NAMES, latestEntry, onNow, type Pick, type Slot, type Up } from "./ring.ts";
import type { Item, Items } from "./stroke.ts";
import { person, story, type Thing } from "./story.ts";

// ---------------------------------------------------------------- the zones

export type Zone = "media" | "feel" | "mom" | "now" | "apps";
/** Top left, top right, bottom left, bottom right; the apps are the circle in the middle. */
export const CORNERS: Zone[] = ["media", "feel", "mom", "now"];
export const ZONE_NAMES: Record<Zone, string> = { media: "Media", feel: "Feeling", mom: "Mom", now: "Now", apps: "Apps" };
/** The middle circle's radius, as a part of the square's side. */
export const CENTRE = 0.22;

/** The zone at (x, y), both 0 to 1 across the square. */
export function zoneAt(x: number, y: number): Zone {
  if (Math.hypot(x - 0.5, y - 0.5) <= CENTRE) return "apps";
  return CORNERS[(y >= 0.5 ? 2 : 0) + (x >= 0.5 ? 1 : 0)];
}

export type Do =
  | { do: "pick"; pick: Pick }
  | { do: "note" } | { do: "event" } | { do: "details" } | { do: "day" }
  | { do: "open"; url: string }
  | { do: "mom"; item: MomItem };
export type FItem = Item<Do>;
export type FItems = Items<Do>;
const empty = (): FItems => Array.from({ length: 8 }, () => null);

/** A folder's items: the first straight on from the folder's own direction, then clear turns away. */
export function folderItems(from: number, items: FItem[]): FItems {
  const out = empty();
  items.slice(0, 8).forEach((x, k) => { out[actSlot(from, k)] = x; });
  return out;
}

// ---------------------------------------------------------------- Now and Feeling

export const EVENT_SLOT = 5;
export const EVENT_GLYPH = "✦";
export const DAY_SLOT = 4;

export function nowWheel(records: Records, now: number): FItems {
  const turn = (s: Slot | null): FItem | null => !s ? null
    : s.folder ? { label: s.label, glyph: s.glyph, folder: s.folder.map(turn) }
    : { label: s.label, glyph: s.glyph, do: s.answer?.pick === "NOTE" ? { do: "note" } : { do: "pick", pick: s.answer! } };
  const root = buildRing(records, now).slots.map(turn);
  root[EVENT_SLOT] ??= { label: "Something happened", glyph: EVENT_GLYPH, do: { do: "event" } };
  return root;
}

export function feelWheel(): FItems {
  const root = empty();
  FEEL_SLOTS.forEach((s, i) => { root[s] = { label: FACE_NAMES[i], glyph: `face:${i + 1}`, do: { do: "pick", pick: { pick: "FEEL", feel: i + 1 } } }; });
  root[DAY_SLOT] = { label: "The day", glyph: "🗓️", do: { do: "day" } };
  return root;
}

// ---------------------------------------------------------------- Media: the web players

export interface Player { type: string; label: string; glyph: string; slot: number; apps: { label: string; glyph: string; home: string; browse: string }[] }
const player = (label: string, glyph: string, home: string, browse = home) => ({ label, glyph, home, browse });
export const PLAYERS: Player[] = [
  { type: "music", label: "Music", glyph: "🎵", slot: 6, apps: [
    player("YouTube Music", "🎵", "https://music.youtube.com/", "https://music.youtube.com/library"), player("Spotify", "🎧", "https://open.spotify.com/")] },
  { type: "podcasts", label: "Podcasts", glyph: "🎙️", slot: 7, apps: [player("Pocket Casts", "🎙️", "https://play.pocketcasts.com/")] },
  { type: "books", label: "Audiobooks", glyph: "📖", slot: 0, apps: [
    player("Libby", "📖", "https://libbyapp.com/shelf"), player("Audible", "🎧", "https://www.audible.com/library")] },
];
/** The tiles' left and top, and their side, as parts of the square (MediaArc). */
export const TILE_SIDE = 0.225;
const NEAR = 0.49 - TILE_SIDE;
export const TILE_AT: Record<string, [number, number]> = { music: [0.008, NEAR], podcasts: [0.03, 0.03], books: [NEAR, 0.008] };
export function tileAt(x: number, y: number): Player | null {
  return PLAYERS.find((p) => { const [l, t] = TILE_AT[p.type]; return x >= l && x <= l + TILE_SIDE && y >= t && y <= t + TILE_SIDE; }) ?? null;
}
/** A swipe towards a tile opens its player where you choose something. */
export function mediaWheel(): FItems {
  const root = empty();
  for (const p of PLAYERS) root[p.slot] = { label: p.label, glyph: p.glyph, folder: folderItems(p.slot, p.apps.map((a) => ({ label: a.label, glyph: a.glyph, do: { do: "open", url: a.browse } }))) };
  return root;
}

// ---------------------------------------------------------------- Apps and habits: lists you type, kept in the hub

const COL = "flick";
/** One thing on a line: an emoji if you like, a name, a web address. "Folder: Name address" puts it in a folder; "-" leaves a direction empty. */
export const APPS_TEXT = `AI: ✳️ Claude https://claude.ai/new
AI: 🤖 Claude Code https://claude.ai/code
📅 Calendar https://calendar.google.com/
💬 Messages https://messages.google.com/web
🖼️ Photos https://photos.google.com/
📁 Drive https://drive.google.com/
🗺️ Maps https://www.google.com/maps
✉️ Gmail https://mail.google.com/
▶️ YouTube https://www.youtube.com/`;
export const HABITS_TEXT = `🦉 Duolingo https://www.duolingo.com/learn
🧩 Boreen https://boreen.ie/`;

export interface Line { folder: string | null; glyph: string; label: string; url: string }
export function parseLines(text: string): (Line | null)[] {
  const out: (Line | null)[] = [];
  for (const raw of text.split("\n")) {
    const l = raw.trim();
    if (!l) continue;
    if (l === "-") { out.push(null); continue; }
    const m = /^(?:([^:]{1,30}):\s+)?(.*?)\s*(https:\/\/\S+)$/.exec(l);
    if (!m) continue;
    let label = m[2].trim(), glyph = "";
    const e = /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D]*)\s*(.*)$/u.exec(label);
    if (e) { glyph = e[1]; label = e[2]; }
    label ||= new URL(m[3]).hostname.replace(/^www\./, "");
    out.push({ folder: m[1]?.trim() || null, glyph: glyph || [...label][0].toUpperCase(), label, url: m[3] });
  }
  return out;
}
/** Lines that can't be read, for saying so. */
export const badLines = (text: string): string[] => text.split("\n").map((l) => l.trim()).filter((l) => l && l !== "-" && !parseLines(l).length);

const textOf = (records: Records, id: string, other: string) => { const t = docs(records, COL)[id]?.text; return typeof t === "string" ? t : other; };
export const appsText = (r: Records) => textOf(r, "apps", APPS_TEXT);
export const habitsText = (r: Records) => textOf(r, "habits", HABITS_TEXT);
export const textDoc = (id: "apps" | "habits", text: string): Out => ({ k: "doc", id: docId(COL, id), c: { text } });

/** The Apps ring: clockwise from up, in the order written. */
export function appsWheel(text: string): FItems {
  const root = empty(), tops: (Line[] | null)[] = [], by = new Map<string, Line[]>();
  for (const l of parseLines(text)) {
    if (!l) { tops.push(null); continue; }
    const had = l.folder && by.get(l.folder);
    if (had) { had.push(l); continue; }
    const list = [l];
    if (l.folder) by.set(l.folder, list);
    tops.push(list);
  }
  const item = (l: Line): FItem => ({ label: l.label, glyph: l.glyph, do: { do: "open", url: l.url } });
  tops.slice(0, 8).forEach((list, i) => {
    if (list) root[i] = list[0].folder ? { label: list[0].folder, glyph: list[0].glyph, folder: folderItems(i, list.map(item)) } : item(list[0]);
  });
  return root;
}

/** The day it is, as Now counts days (from 4am). */
export const dayName = (now: number, tz: string) => { const w = wallOf(dayStart(now, tz), tz); return `${w.y}-${w.m}-${w.d}`; };
export interface Habit { key: string; label: string; glyph: string; url: string; done: boolean }
export function habits(records: Records, now: number, tz: string): Habit[] {
  const all = docs(records, COL), today = dayName(now, tz);
  return parseLines(habitsText(records)).filter((l): l is Line => !!l).slice(0, 8)
    .map((l) => { const key = l.label.toLowerCase(); return { key, label: l.label, glyph: l.glyph, url: l.url, done: all[`habit-${key}`]?.day === today }; });
}
export const habitDoc = (key: string, done: boolean, now: number, tz: string): Out => ({ k: "doc", id: docId(COL, `habit-${key}`), c: { day: done ? dayName(now, tz) : "" } });

// ---------------------------------------------------------------- Mom: a ring that isn't in this public repo

/** One thing on her ring. The ring itself comes from a file you load once (docs/flick.md). */
export interface MomItem {
  label: string; glyph: string; at?: number; ring?: MomItem[];
  /** what's sent to her sheet */
  field?: string; value?: string;
  /** picked again, it's taken back */
  toggle?: boolean;
  /** what to ask first */
  ask?: "one" | "many" | "checks" | "text" | "number" | "links";
  hint?: string; options?: [string, string][];
  /** its words while she's asleep, or while its field is ticked */
  alt?: { label: string; glyph: string };
  /** a page to open; "sheet" is her sheet */
  url?: string;
}
export interface MomSetup { title: string; line: string; pill: string; ring: MomItem[] }
export interface MomStatus {
  /** when it was read, and the day it was about */
  at: number; day: string;
  sleep: { state?: string; since?: number; kind?: string; nightUpSince?: number };
  today: Record<string, string>; sheetUrl: string;
}
const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === "object" && !Array.isArray(x);
function momItem(x: unknown, depth = 0): MomItem | null {
  if (!isObj(x) || typeof x.label !== "string") return null;
  const out = { ...x, glyph: String(x.glyph ?? x.label.slice(0, 1)) } as MomItem;
  if (Array.isArray(x.ring) && depth < 3) out.ring = x.ring.map((y: unknown) => momItem(y, depth + 1)).filter((y): y is MomItem => !!y);
  else delete out.ring;
  if (!Array.isArray(x.options)) delete out.options;
  return out;
}
export function momSetup(records: Records): MomSetup | null {
  const c = docs(records, COL).mom;
  if (!c || !Array.isArray(c.ring)) return null;
  return { title: String(c.title ?? "Mom"), line: String(c.line ?? ""), pill: String(c.pill ?? ""), ring: c.ring.map((x: unknown) => momItem(x)).filter((x: MomItem | null): x is MomItem => !!x) };
}
const ticked = (v: string | undefined) => /^(true|yes|✓|1)$/i.test((v ?? "").trim());
/** Today's values: none once the day they were read on is over. */
const todays = (s: MomStatus | null, now: number, tz: string) => (s && s.day === dayName(now, tz) ? s.today : {});
export const momDone = (s: MomStatus | null, field: string, now: number, tz: string) => ticked(todays(s, now, tz)[field]);

export function momWheel(setup: MomSetup, s: MomStatus | null, now: number, tz: string): FItems {
  const item = (m: MomItem, slot: number): FItem => {
    if (m.ring) return { label: m.label, glyph: m.glyph, folder: ring(m.ring, (k) => actSlot(slot, k)) };
    const other = m.alt && (m.field === "sleep" ? s?.sleep.state === "asleep" : !!m.field && momDone(s, m.field, now, tz));
    return { label: other ? m.alt!.label : m.label, glyph: other ? m.alt!.glyph : m.glyph, do: { do: "mom", item: m } };
  };
  /** Each in its own direction (`at`), or by its place in the list. */
  const ring = (list: MomItem[], place: (k: number) => number): FItems => {
    const out = empty();
    list.slice(0, 8).forEach((x, k) => { const at = x.at ?? place(k); if (at >= 0 && at < 8) out[at] = item(x, at); });
    return out;
  };
  return ring(setup.ring, (k) => k);
}
export function momSays(setup: MomSetup | null, s: MomStatus | null, now: number, tz: string, clock: (ms: number) => string): { glyph: string; title: string; line: string } {
  if (!s) return { glyph: "?", title: "Not read yet", line: "" };
  const z = s.sleep, line = (todays(s, now, tz)[setup?.line ?? ""] ?? "").replace(/\s*\([^)]*\)/g, "").trim();
  if (z.state === "asleep") return { glyph: "😴", title: `${z.kind === "nap" ? "Nap" : "Asleep"} since ${clock(z.since ?? s.at)}`, line };
  if (z.nightUpSince) return { glyph: "🌙", title: `Up since ${clock(z.nightUpSince)}`, line };
  return { glyph: "☀️", title: "Awake", line };
}
/** What a pick sends; null when it has to be asked first, or it's only a page. */
export function momSend(m: MomItem, s: MomStatus | null, now: number, tz: string): Record<string, string> | null {
  if (!m.field || m.ask) return null;
  if (m.toggle) return { field: m.field, value: String(!momDone(s, m.field, now, tz)) };
  return m.value === undefined ? { field: m.field } : { field: m.field, value: m.value };
}

// ---------------------------------------------------------------- what the zones show

/** Part of the day: what, who, how it felt. An event stands where it happened. */
export interface Stretch { at: number; to: number | null; acts: Thing[]; with: Thing[]; feel: string; event: boolean; note: boolean }
export interface Scene {
  on: { id: string; acts: Thing[]; title: string | null; since: number; with: Thing[]; place: Thing | null; context: Thing | null } | null;
  idle: number | null;
  lastPlace: Thing | null;
  up: Up | null;
  mood: { face: number; name: string; emoji: string; tags: Thing[]; at: number } | null;
  day: Stretch[];
}

const live = <T extends Rec>(r: Records, id: string | null | undefined, k: string): T | null => { const x = id ? r[id] : undefined; return x && !x.del && x.k === k ? (x as T) : null; };
const linkThings = (r: Records, e: EntryRec, kind: string) => (e.links ?? []).map((id) => live<LinkRec>(r, id, "link")).filter((l): l is LinkRec => l?.kind === kind);
const thing = (l: LinkRec): Thing => ({ name: l.title, emoji: l.emoji });

export function scene(r: Records, now: number, tz: string): Scene {
  const e = latestEntry(r, now), on = onNow(r, now);
  const from = dayStart(now, tz);
  const list = Object.values(r).filter((x): x is EntryRec => x.k === "entry" && !x.del && (x as EntryRec).start <= now && (x as EntryRec).start > now - DAY).sort((a, b) => b.start - a.start);
  const place = (x: EntryRec) => { const l = linkThings(r, x, "place")[0]; return l ? thing(l) : null; };
  const felt = Object.values(r).filter((x): x is MomentRec => x.k === "moment" && !x.del && (x as MomentRec).kind === "feeling" && (x as MomentRec).ts <= now && (x as MomentRec).ts > now - DAY && !!live(r, (x as MomentRec).mood, "mood"))
    .sort((a, b) => b.ts - a.ts)[0];
  const mood = felt ? live<MoodRec>(r, felt.mood, "mood") : null;
  const ctx = e && live<LinkRec>(r, e.ctx, "link");
  const day: Stretch[] = [];
  for (const row of story(r, from, from + DAY, now)) {
    if (row.kind === "did") day.push({ at: row.start, to: row.running ? null : row.end, acts: row.acts.length ? row.acts : [{ name: row.name, emoji: "" }], with: row.people, feel: row.marks.findLast((m) => m.feeling)?.emoji ?? "", event: false, note: false });
    for (const m of row.marks) if (m.event) day.push({ at: m.ts, to: m.ts, acts: [{ name: "", emoji: m.emoji || "✎" }], with: m.people, feel: "", event: true, note: !!m.note });
  }
  return {
    on: e && on ? {
      id: e.id, title: on.title, since: e.start, with: linkThings(r, e, "person").map((l) => person(r, l)), place: place(e), context: ctx ? thing(ctx) : null,
      acts: [e.act, ...e.extras.filter((x) => x !== e.act)].map((id) => actOf(r, id)).filter((a): a is ActRec => !!a).map((a) => ({ name: a.name, emoji: a.emoji })),
    } : null,
    idle: e && !on ? e.start : null,
    lastPlace: list.map(place).find((p) => p) ?? null,
    up: buildRing(r, now).up,
    mood: mood && felt ? { face: Math.min(5, Math.max(1, 6 - mood.level)), name: mood.name, emoji: mood.emoji, at: felt.ts, tags: felt.tags.map((t) => live<TagRec>(r, t, "tag")).filter((t): t is TagRec => !!t).map((t) => ({ name: t.name, emoji: t.emoji })) } : null,
    day,
  };
}

/** "4m", "1h 20m", "3h", "2d": short, for next to a name. */
export function short(ms: number): string {
  const m = Math.max(0, Math.floor(ms / MIN));
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  if (m < 24 * 60) return m % 60 === 0 || m >= 360 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${Math.floor(m / 1440)}d`;
}
/** The Now zone's lines: what, how long (and what it's part of), the planned step. */
export function nowSays(s: Scene, now: number): string[] {
  const out: string[] = [];
  if (s.on) {
    out.push(s.on.title?.trim() || s.on.acts.map((a) => a.name).join(" + ") || "An activity");
    out.push([short(now - s.on.since), s.on.context && [s.on.context.emoji, s.on.context.name].filter(Boolean).join(" ")].filter(Boolean).join(" · "));
  } else { out.push("Nothing on"); if (s.idle) out.push(short(now - s.idle)); }
  if (s.up) out.push(`▸ ${s.up.phase === "DOING" ? s.up.line : [s.up.line, s.up.title].filter(Boolean).join(" · ")}`);
  return out;
}

const EVENT_MS = 20 * MIN;
export const length = (d: Stretch, now: number) => (d.event ? EVENT_MS : (d.to ?? now) - d.at);
/** At most `n`, in order: the same thing with the same people in a row is one; then the shortest go, never the latest or what's going on. */
export function fitDay(day: Stretch[], n: number, now: number): Stretch[] {
  if (n <= 0) return [];
  const key = (d: Stretch) => JSON.stringify([d.acts.map((a) => a.name), d.with.map((p) => p.name)]);
  const did: Stretch[] = [];
  for (const d of day.filter((x) => !x.event)) {
    const last = did.at(-1);
    if (last && key(last) === key(d)) did[did.length - 1] = { ...last, to: d.to, feel: d.feel || last.feel }; else did.push(d);
  }
  const all = [...did, ...day.filter((x) => x.event)].sort((a, b) => a.at - b.at);
  while (all.length > n) {
    let goes = 0, least = Infinity;
    all.slice(0, -1).forEach((d, i) => { const l = length(d, now); if (d.to !== null && l < least) { least = l; goes = i; } });
    all.splice(goes, 1);
  }
  return all;
}

/** Where the day goes round the middle, clockwise, the outer arc first; everything a part of the square's side (Landscape.drawDay). */
export const DAY_TALL = 0.096;
const DAY_STEP = 0.08, DAY_LABEL = 0.078;
export interface Placed { d: Stretch; x: number; y: number }
export interface Arc { r: number; from: number; to: number; at: number; items: Placed[] }
export function dayArcs(day: Stretch[], now: number): Arc[] {
  const arcs = [1, 0].map((k) => {
    const r = CENTRE + DAY_TALL * 0.68 + DAY_TALL * 1.22 * k, from = (DAY_LABEL + DAY_STEP / 2) / r, turn = DAY_STEP / r;
    return { r, from, turn, fits: Math.floor((Math.PI / 2 - (DAY_TALL * 0.42) / r - from) / turn) + 1 };
  });
  const sets = fitDay(day, arcs.reduce((n, a) => n + a.fits, 0), now), out: Arc[] = [];
  let k = 0;
  for (const a of arcs) {
    const here = sets.slice(k, k + a.fits);
    if (!here.length) break;
    k += here.length;
    out.push({ r: a.r, from: a.from, to: a.from + a.turn * (here.length - 1), at: here[0].at, items: here.map((d, i) => ({ d, x: 0.5 + a.r * Math.sin(a.from + a.turn * i), y: 0.5 - a.r * Math.cos(a.from + a.turn * i) })) });
  }
  return out;
}

// ---------------------------------------------------------------- what the boxes offer and write

/** People or places to choose from: those used lately first, then by name. `on` always stays in. */
export function linkChoices(r: Records, kind: "person" | "place", on: string[] = []): LinkRec[] {
  const uses = new Map<string, number>();
  const use = (id: string) => uses.set(id, (uses.get(id) ?? 0) + 1);
  for (const x of Object.values(r)) {
    if (x.del) continue;
    if (x.k === "entry") ((x as EntryRec).links ?? []).forEach(use);
    else if (x.k === "moment") (x as MomentRec).refs.filter((f) => f[0] === "link").forEach((f) => use(f[1]));
  }
  return Object.values(r).filter((x): x is LinkRec => x.k === "link" && !x.del && (x as LinkRec).kind === kind && (!(x as LinkRec).archived || on.includes(x.id)))
    .sort((a, b) => Number(on.includes(b.id)) - Number(on.includes(a.id)) || (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.title.localeCompare(b.title));
}
export function actChoices(r: Records, on: string[] = []): ActRec[] {
  return Object.values(r).filter((x): x is ActRec => x.k === "act" && !x.del && x.id !== "idle" && ((!(x as ActRec).archived && (x as ActRec).show) || on.includes(x.id)))
    .sort((a, b) => Number(on.includes(b.id)) - Number(on.includes(a.id)) || a.pos - b.pos);
}

/** What's on, with who, where, what else and your own words changed. Everything else on it stays. */
export function editEntry(r: Records, id: string, o: { people: string[]; place: string | null; extras: string[]; title: string }): Out | null {
  const e = live<EntryRec>(r, id, "entry");
  if (!e || e.act === "idle") return null;
  const kept = (e.links ?? []).filter((x) => { const l = live<LinkRec>(r, x, "link"); return !l || (l.kind !== "person" && l.kind !== "place"); });
  const rec = entryRec(e.id, e.act, e.start, { links: [...kept, ...o.people, ...(o.place ? [o.place] : [])], ctx: e.ctx, title: e.plan ? e.title : o.title.trim() || null, plan: e.plan });
  return { ...rec, extras: [...new Set(o.extras)].filter((x) => x !== e.act) };
}

/** How to ask which one an activity is, by its name (as Now's FreeWrite.ask). */
export function askWhich(name: string): string {
  const w = name.toLowerCase().split(/[^\p{L}\p{N}]+/u), has = (...starts: string[]) => w.some((x) => starts.some((s) => x.startsWith(s)));
  if (has("game", "gaming")) return "Which game?";
  if (has("watch", "movie", "film", "tv")) return "Watching what?";
  if (has("read", "book")) return "Reading what?";
  if (has("listen", "music", "podcast")) return "Listening to what?";
  return "Which one?";
}
/** Titles used with this activity before, newest first. */
export function titlesOf(r: Records, act: string, max = 12): string[] {
  const seen = new Map<string, string>();
  for (const e of Object.values(r).filter((x): x is EntryRec => x.k === "entry" && !x.del && (x as EntryRec).act === act && !(x as EntryRec).plan).sort((a, b) => b.start - a.start)) {
    const t = e.title?.trim();
    if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  }
  return [...seen.values()].slice(0, max);
}

/** Something that happened while what's on goes on (Now's event box): at most one activity, people, a note. */
export function eventRec(r: Records, o: { act: string | null; people: string[]; text: string }, now: number, ids: Ids): Out | null {
  const text = o.text.trim();
  if (!o.act && !o.people.length && !text) return null;
  const latest = latestEntry(r, now);
  return {
    k: "moment", id: ids.moment(), ts: now, kind: "event", title: "", text, mood: null, entry: latest && latest.act !== "idle" ? latest.id : null, tags: [],
    refs: [...(o.act ? [["activity", o.act]] : []), ...[...new Set(o.people)].map((p) => ["link", p])], src: null,
  };
}

/** Records that put things back as they were in `before`: what was new is deleted, what was changed gets its old version. */
export function undo(before: Records, out: { k: string; id: string }[]): Out[] {
  return out.map(({ k, id }) => {
    const had = before[id];
    if (!had) return { k, id, del: true };
    const { v: _v, dev: _d, ...rest } = had;
    return rest as unknown as Out;
  });
}

