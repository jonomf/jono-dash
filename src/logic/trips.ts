// Trips: pure logic. Travel times in the airports' own time zones, and the packing list.
// Never call a place "home" in anything shown: name it (from, to, back).
import type { Records } from "../hub/records.ts";
import { instantOfWall, zoneName } from "../time.ts";
import { docs, type Obj } from "./docs.ts";

export interface Leg { k: string; type: "flight" | "stay" | "other"; title: string; from?: string; to?: string; dep?: string; arr?: string; conf?: string; note?: string }
export interface Todo { k: string; t: string; d?: boolean; o?: number }
export interface Trip {
  k: string; name: string; start?: string; end?: string; from?: string; to?: string;
  /** only when it isn't back to `from` */
  back?: string;
  /** where things you leave there go in the inventory */
  stay?: string;
  note?: string; src?: string;
  sets: Record<string, boolean>; legs: Record<string, Obj>; todo: Record<string, Obj>; pack: Record<string, Obj>;
}
/** One packing line. `set`: only on trips with that set on. `t`: a task before leaving. `w`: one way. `ht`: a task before coming back.
    State: `p` packed, `sk` not bringing, `h` packed to come back, `lv` staying there, `pv`/`hv` where it was before the tick. */
export interface Line extends Obj { k: string; n: string; sec: string; set?: string; inv?: string; q?: string; o?: number }
export interface Usual { cities: string[]; secs: string[]; sets: Record<string, { l: string; o: number }>; items: Record<string, Obj> }
export type Phase = "go" | "back";

const okDay = (s?: string): s is string => /^\d{4}-\d\d-\d\d/.test(s ?? "");
/** Entries still there (removed ones are marked `x`). */
export const live = <T>(o: Record<string, Obj> | undefined): T[] => Object.entries(o ?? {}).filter(([, v]) => v && !v.x).map(([k, v]) => ({ ...v, k }) as T);

export function trips(records: Records): Trip[] {
  return Object.entries(docs(records, "trips")).map(([k, d]) => ({ ...d, k, name: String(d.name || "Trip") }) as Trip)
    .sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999") || a.name.localeCompare(b.name));
}
export function usual(records: Records): Usual {
  const u = docs(records, "packing").usual ?? {};
  return { cities: u.cities ?? [], secs: u.secs ?? [], sets: u.sets ?? {}, items: u.items ?? {} };
}
export const past = (t: Trip, today: string) => okDay(t.end || t.start) && (t.end || t.start)! < today;
export const during = (t: Trip, today: string) => okDay(t.start) && t.start <= today && !past(t, today);
/** The trip to open on: the one under way, the next one, one without dates, or the last. */
export const current = (all: Trip[], today: string): Trip | undefined =>
  all.find((t) => during(t, today)) ?? all.find((t) => okDay(t.start) && !past(t, today)) ?? all.find((t) => !okDay(t.start)) ?? all.at(-1);

// ---------------------------------------------------------------- times
const ZONES: Record<string, string> = {};
for (const [z, codes] of [["America/Los_Angeles", "SFO OAK SJC LAX BUR SNA SAN SMF RNO SEA PDX LAS"], ["America/Denver", "DEN SLC ABQ"], ["America/Phoenix", "PHX TUS"], ["America/Chicago", "ORD MDW DFW DAL IAH HOU AUS SAT MSP MSY BNA STL MCI"], ["America/New_York", "BOS PVD MHT JFK LGA EWR PHL BWI IAD DCA RDU CLT ATL MIA FLL MCO TPA DTW CLE PIT PWM BUF"], ["Pacific/Honolulu", "HNL OGG KOA LIH"], ["America/Anchorage", "ANC"], ["America/Mexico_City", "MEX GDL OAX PVR"], ["America/Cancun", "CUN"], ["America/Mazatlan", "SJD LAP"], ["America/Santiago", "SCL"], ["Europe/London", "LHR LGW"], ["Europe/Dublin", "DUB SNN"], ["Europe/Paris", "CDG"], ["Europe/Amsterdam", "AMS"], ["Europe/Madrid", "MAD BCN"], ["Asia/Tokyo", "NRT HND KIX"], ["Asia/Singapore", "SIN"], ["Asia/Makassar", "DPS"], ["America/Toronto", "YYZ YUL"], ["America/Vancouver", "YVR"]])
  for (const c of codes.split(" ")) ZONES[c] = z;
/** An airport's time zone, when it's one we know. */
export const zoneOf = (code?: string): string | undefined => ZONES[(code ?? "").trim().toUpperCase()];
/** The moment a local time (YYYY-MM-DDTHH:MM) is at an airport; `here` is the zone when the airport isn't known. NaN without a day. */
export function instant(local: string | undefined, code: string | undefined, here: string): number {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(local ?? "");
  return m ? instantOfWall(+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0), zoneOf(code) ?? here) : NaN;
}
export const timeText = (local?: string): string => {
  const m = /T(\d\d):(\d\d)/.exec(local ?? "");
  return m ? `${+m[1] % 12 || 12}:${m[2]} ${+m[1] < 12 ? "am" : "pm"}` : "";
};
/** The zone's short name (EST, PDT) at that time, when the airport is known. */
export const zoneText = (local: string | undefined, code: string | undefined): string => { const z = zoneOf(code), ms = instant(local, code, "UTC"); return z && !Number.isNaN(ms) ? zoneName(ms, z) : ""; };
export const legs = (t: Trip): Leg[] => live<Leg>(t.legs).sort((a, b) => (a.dep || "9").localeCompare(b.dep || "9"));
/** The next travel of all, on any trip. */
export function nextLeg(all: Trip[], now: number, here: string): { trip: Trip; leg: Leg; at: number } | null {
  return all.flatMap((trip) => legs(trip).map((leg) => ({ trip, leg, at: instant(leg.dep, leg.from, here) }))).filter((x) => x.at > now).sort((a, b) => a.at - b.at)[0] ?? null;
}

// ---------------------------------------------------------------- packing
/** Everything that belongs on a trip's list: the usual list (with the trip's sets), and what was added just for it. */
export function lines(t: Trip, u: Usual): Line[] {
  const out: Line[] = [];
  for (const m of live<Line>(u.items)) {
    const s = t.pack[m.k] ?? {};
    if (s.x || (m.set && !t.sets[m.set] && !s.p)) continue;
    out.push({ ...m, ...s, k: m.k, n: s.n || m.n, sec: s.sec || m.sec || "Etc", set: m.set });
  }
  for (const [k, s] of Object.entries(t.pack)) if ((!u.items[k] || u.items[k].x) && s && !s.x && s.n) out.push({ ...s, k, n: s.n, sec: s.sec || "Etc", o: s.o ?? 900 });
  return out.sort((a, b) => (a.o ?? 900) - (b.o ?? 900));
}
/** What's on the list for a direction: on the way back, what was packed on the way there. */
export const linesFor = (all: Line[], p: Phase) => all.filter((l) => (p === "back" ? l.ht || (l.p && !l.t && !l.w) : !l.ht && !l.add));
export const isDone = (l: Line, p: Phase) => !!(p === "back" ? l.h : l.p);
export const isOff = (l: Line, p: Phase) => !!(p === "back" ? l.lv : l.sk);
/** On the way back once the trip has started (from its second day). */
export const phaseOf = (t: Trip, today: string): Phase => (during(t, today) && t.start! < today ? "back" : "go");
export const returnTo = (t: Trip) => t.back || t.from || "";
export const directions = (t: Trip): Record<Phase, string> => t.to
  ? { go: t.from ? `${t.from} → ${t.to}` : `To ${t.to}`, back: returnTo(t) ? `${t.to} → ${returnTo(t)}` : `Leaving ${t.to}` } : { go: "Going", back: "Coming back" };
/** Section names that depend on the trip: the list says "Before you leave", the page says which place. */
export const sectionName = (s: string, t: Trip) => (/^before you leave$/i.test(s) ? (t.from ? `Before leaving ${t.from}` : s) : /^before you head \w+$/i.test(s) ? (t.to ? `Before leaving ${t.to}` : "Before the trip back") : s);
export function progress(t: Trip, u: Usual, p: Phase): { done: number; of: number } {
  const L = linesFor(lines(t, u), p).filter((l) => !isOff(l, p));
  return { done: L.filter((l) => isDone(l, p)).length, of: L.length };
}
