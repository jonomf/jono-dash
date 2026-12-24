// The calendar's arithmetic: day windows, hour marks, clipping, overlap columns, plan-vs-actual
// matching. Pure and DOM-free, so it's tested in node.
import { addDays, dateOfDay, dayStartAt, HOUR, MIN, offsetAt, wallOf, zoneName } from "./zone.ts";

/** A block of time to draw. The calendar keeps no data: callers hand these in. */
export interface CalBlock {
  /** unique among the blocks of one track */
  id: string;
  start: number;
  /** ms; for something still running, the time it was looked at */
  end: number;
  title: string;
  /** what sort of time; picks a colour when there's no `color` */
  kind: string;
  /** "running", "done", "todo", "doing", "paused", "skipped", "unmarked", … */
  status: string;
  emoji?: string;
  /** a CSS colour, when the source has one */
  color?: string;
  /** in an "actual" track: the id of the planned block this one carried out */
  ref?: string;
}

/** A column of blocks. Two tracks side by side compare planned (role "plan") with what happened ("actual"). */
export interface Track { id: string; label: string; blocks: CalBlock[]; role?: "plan" | "actual" }

export interface Win { start: number; end: number }

// ---------------------------------------------------------------- days and weeks

/** The day containing `at` in `tz`, when days start at `hour`. 23 or 25 hours long across a DST change. */
export function dayWindow(at: number, tz: string, hour = 0): Win {
  const start = dayStartAt(at, tz, hour);
  return { start, end: addDays(start, 1, tz, hour) };
}

/** The seven days of the week containing `at` (weekStart: 0 Sunday, 1 Monday). */
export function weekDays(at: number, tz: string, hour = 0, weekStart = 1): Win[] {
  const first = dayStartAt(at, tz, hour);
  const { y, m, d } = dateOfDay(first, tz);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const back = (dow - weekStart + 7) % 7;
  const out: Win[] = [];
  for (let i = 0; i < 7; i++) {
    const s = addDays(first, i - back, tz, hour);
    out.push({ start: s, end: addDays(s, 1, tz, hour) });
  }
  return out;
}

export interface HourMark {
  t: number;
  /** 0..1 down the window, by real time */
  frac: number;
  label: string;
  /** the clocks went back: this hour happens a second time */
  again: boolean;
  /** the clocks went forward just before this mark (an hour was skipped) */
  jump: boolean;
}

/**
 * A mark at every hour in the window, by real time, so a 25-hour day has 25 marks and the repeated
 * hour shows twice. (Zones with half-hour DST shifts get marks every real hour.)
 */
export function hourMarks(win: Win, tz: string, label: (t: number) => string = (t) => String(wallOf(t, tz).h)): HourMark[] {
  const out: HourMark[] = [];
  const len = win.end - win.start;
  // first whole wall hour at or after the start
  const w0 = wallOf(win.start, tz);
  let t = win.start + (w0.mi || w0.s ? (60 - w0.mi) * MIN - w0.s * 1000 : 0);
  let prev: number | null = null;
  for (; t < win.end; t += HOUR) {
    const h = wallOf(t, tz).h;
    out.push({ t, frac: (t - win.start) / len, label: label(t), again: prev !== null && h === prev, jump: prev !== null && h === (prev + 2) % 24 });
    prev = h;
  }
  return out;
}

/** Where `t` sits down a week-view column: by wall clock, hours since `hour`, 0..1 (a skipped hour leaves a gap, a repeated one overlaps). */
export function wallFrac(t: number, day: Win, tz: string, hour = 0): number {
  if (t <= day.start) return 0;
  if (t >= day.end) return 1;
  const w = wallOf(t, tz);
  const mins = ((w.h - hour + 24) % 24) * 60 + w.mi + w.s / 60;
  return Math.min(1, Math.max(0, mins / 1440));
}

// ---------------------------------------------------------------- clipping and overlaps

export interface Piece {
  block: CalBlock;
  start: number;
  end: number;
  /** the block began before the window / goes on after it */
  cutStart: boolean;
  cutEnd: boolean;
}

/** The parts of the blocks inside the window. Blocks with an end before their start are taken as points. */
export function clip(blocks: CalBlock[], win: Win): Piece[] {
  const out: Piece[] = [];
  for (const b of blocks) {
    const s = b.start, e = Math.max(b.start, b.end);
    const inside = e > s ? s < win.end && e > win.start : s >= win.start && s < win.end;
    if (!inside) continue;
    out.push({ block: b, start: Math.max(s, win.start), end: Math.min(e, win.end), cutStart: s < win.start, cutEnd: e > win.end });
  }
  return out;
}

export interface Placed extends Piece {
  /** column within its overlap group, 0-based */
  col: number;
  /** columns in its overlap group */
  cols: number;
  /** how many columns it may stretch across (free columns to its right) */
  span: number;
}

/**
 * Side-by-side columns for overlapping pieces, like a desk calendar. A piece counts as at least
 * `minMs` long (its drawn height), so short ones that would cover each other also go side by side.
 * Back-to-back pieces (one ends as the next starts) don't overlap.
 */
export function columns(pieces: Piece[], minMs = 0): Placed[] {
  const effEnd = (p: Piece) => Math.max(p.end, p.start + minMs);
  const sorted = [...pieces].sort((a, b) => a.start - b.start || effEnd(b) - effEnd(a) || (a.block.id < b.block.id ? -1 : 1));
  const out: Placed[] = [];
  let group: Placed[] = [];
  let colEnds: number[] = [];
  let groupEnd = -Infinity;
  const close = () => {
    const cols = colEnds.length;
    for (const p of group) {
      p.cols = cols;
      let span = 1;
      for (let c = p.col + 1; c < cols; c++) {
        if (group.some((q) => q.col === c && q.start < effEnd(p) && effEnd(q) > p.start)) break;
        span++;
      }
      p.span = span;
    }
    out.push(...group);
    group = []; colEnds = []; groupEnd = -Infinity;
  };
  for (const p of sorted) {
    if (p.start >= groupEnd && group.length) close();
    let col = colEnds.findIndex((e) => e <= p.start);
    if (col < 0) { col = colEnds.length; colEnds.push(0); }
    colEnds[col] = effEnd(p);
    group.push({ ...p, col, cols: 1, span: 1 });
    groupEnd = Math.max(groupEnd, effEnd(p));
  }
  if (group.length) close();
  return out;
}

// ---------------------------------------------------------------- planned vs actual

export interface Link {
  plan: CalBlock;
  /** what was done for it, in time order (a step paused and resumed has more than one) */
  actual: CalBlock[];
  /** actual start minus planned start, ms (positive: late) */
  startDelta: number;
  /** actual end minus planned end, ms (positive: ran over) */
  endDelta: number;
  planMs: number;
  actualMs: number;
}

export interface Comparison {
  links: Link[];
  /** planned blocks nobody did: their end has passed, not done or skipped, nothing logged */
  missed: CalBlock[];
  /** actual blocks that match no plan */
  unplanned: CalBlock[];
  /** actual block id -> its link */
  byActual: Map<string, Link>;
  byPlan: Map<string, Link>;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Pairs what happened with what was planned. An actual block matches the planned block its `ref`
 * names; one without a ref matches a planned block with the same title that starts within
 * `near` of it. Slack ("buffer") steps are never missed.
 */
export function compare(plan: CalBlock[], actual: CalBlock[], now: number, near = 2 * HOUR): Comparison {
  const byPlanId = new Map(plan.map((p) => [p.id, p]));
  const found = new Map<string, CalBlock[]>();
  const unplanned: CalBlock[] = [];
  for (const a of [...actual].sort((x, y) => x.start - y.start)) {
    let p = a.ref ? byPlanId.get(a.ref) : undefined;
    if (!p && !a.ref) p = plan.find((q) => norm(q.title) === norm(a.title) && Math.abs(q.start - a.start) <= near);
    if (!p) { unplanned.push(a); continue; }
    const list = found.get(p.id) ?? [];
    list.push(a);
    found.set(p.id, list);
  }
  const links: Link[] = [];
  const byActual = new Map<string, Link>();
  const byPlan = new Map<string, Link>();
  for (const p of plan) {
    const acts = found.get(p.id);
    if (!acts) continue;
    const first = acts[0], last = acts[acts.length - 1];
    const link: Link = {
      plan: p, actual: acts, startDelta: first.start - p.start, endDelta: last.end - p.end,
      planMs: p.end - p.start, actualMs: acts.reduce((s, a) => s + Math.max(0, a.end - a.start), 0),
    };
    links.push(link);
    byPlan.set(p.id, link);
    for (const a of acts) byActual.set(a.id, link);
  }
  const missed = plan.filter((p) => !found.has(p.id) && p.end <= now && p.kind !== "buffer" && p.status !== "done" && p.status !== "skipped");
  return { links, missed, unplanned, byActual, byPlan };
}

/** How far off a start was, in words: "on time", "12m late", "5m early" (within `slack` counts as on time). */
export function startWords(delta: number, slack = 2 * MIN): string {
  if (Math.abs(delta) <= slack) return "on time";
  const m = Math.round(Math.abs(delta) / MIN);
  const t = m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
  return `${t} ${delta > 0 ? "late" : "early"}`;
}

/** "+12m", "−5m", "±0" for a badge */
export function deltaBadge(delta: number, slack = 2 * MIN): string {
  if (Math.abs(delta) <= slack) return "±0";
  const m = Math.round(Math.abs(delta) / MIN);
  const t = m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`;
  return `${delta > 0 ? "+" : "−"}${t}`;
}

// ---------------------------------------------------------------- zones and strips

/**
 * A note when times are shown in a zone other than the device's (different offset at `at`):
 * "Times in Tokyo (GMT+9), 16 h ahead of here". Null when they match.
 */
export function zoneNote(tz: string, device: string, at: number): string | null {
  if (tz === device) return null;
  const diff = offsetAt(at, tz) - offsetAt(at, device);
  if (diff === 0) return null;
  const city = tz.split("/").pop()!.replace(/_/g, " ");
  const h = Math.abs(diff) / HOUR;
  const hs = Number.isInteger(h) ? `${h} h` : `${Math.floor(h)} h ${Math.round((h % 1) * 60)} min`;
  return `Times in ${city} (${zoneName(at, tz)}), ${hs} ${diff > 0 ? "ahead of" : "behind"} here`;
}

/**
 * The part of a day worth showing in a small strip: whole hours around the blocks and `now`,
 * at least `minHours` long, inside the day.
 */
export function stripWindow(day: Win, blocks: CalBlock[], now: number | null, minHours = 6): Win {
  const pts: number[] = [];
  for (const p of clip(blocks, day)) pts.push(p.start, p.end);
  if (now !== null && now >= day.start && now < day.end) pts.push(now);
  if (!pts.length) return day;
  const hr = (t: number) => day.start + Math.floor((t - day.start) / HOUR) * HOUR;
  let s = hr(Math.min(...pts));
  let e = Math.min(day.end, hr(Math.max(...pts)) + HOUR);
  if (e - s < minHours * HOUR) {
    const extra = minHours * HOUR - (e - s);
    s = Math.max(day.start, s - Math.floor(extra / 2 / HOUR) * HOUR);
    e = Math.min(day.end, s + minHours * HOUR);
    s = Math.max(day.start, e - minHours * HOUR);
  }
  return { start: s, end: e };
}
