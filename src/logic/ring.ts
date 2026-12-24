// The "what are you doing?" ring: what's on it and where each answer sits. Pure.
//
// The same ring as the phone's (now-widget docs/FLICK.md, FlickRing.kt, and flick-widget Doing.kt),
// so it's one habit on both: eight directions, N first and clockwise.
//   N  the planned step (the easiest pick)
//   NE E SE S SW  Now's activity groups, in Now's order (a group of one is the activity itself)
//   W  Nothing right now      NW  Add a note
// Inside a group its activities sit around the group's own direction: the first straight on (a
// flick through picks it), then clear turns away. The optional feeling ring has five faces, bad to
// good, from W round to E over the top.
import { planRecId, stepRecId, type ActRec, type EntryRec, type PlanRec, type PlanStep, type Records, type StepRec } from "../hub/records.ts";
import { clock, HOUR } from "../time.ts";
import { entries } from "./now.ts";

export const SLOTS = 8;
export const DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export const UP_SLOT = 0;
export const GROUP_SLOTS = [1, 2, 3, 4, 5];
export const SPARE_SLOTS = [6, 7];
export const ACT_OFFSETS = [0, -2, 2, 4, -3, 3, -1, 1];
/** faces 1 (bad) to 5 (good) */
export const FEEL_SLOTS = [6, 7, 0, 1, 2];
export const MAX_GROUPS = 5;
export const UNGROUPED = "Ungrouped";
export const MORE = "More";

/** A plan is stale this long after its deadline. */
export const STALE_MS = 12 * HOUR;
/** With nothing due, the next step can be started early from this long before its time. */
export const AHEAD_MS = 12 * HOUR;

// ---------------------------------------------------------------- plans: which step to offer (PlanSteps.offer)

export type Phase = "CURRENT" | "LATE" | "PAUSED" | "DOING" | "NEXT";
/** What Up does: start it, mark it done, or go back to it. */
export type UpTap = "DO" | "DONE" | "RESUME";

export interface Up {
  /** `<plan id>/<step key>` */
  ref: string;
  plan: string;
  key: string;
  title: string;
  /** "until 5:20 pm", "due 3:10 pm", "at 6:05 pm" */
  line: string;
  phase: Phase;
  tap: UpTap;
}

export const ref = (plan: string, key: string) => `${plan}/${key}`;
export const planIdOf = (p: PlanRec) => p.id.replace(/^backplan:p:/, "");
export const live = (p: PlanRec, now: number) => p.state === "active" && now < p.deadline + STALE_MS;
/** Something for the user to do: their own, and not a buffer. */
export const mine = (s: PlanStep) => s.who.includes("me") && s.kind !== "buffer";

export function livePlans(records: Records, now: number): PlanRec[] {
  return Object.values(records).filter((r): r is PlanRec => r.k === "plan" && !r.del && live(r as PlanRec, now))
    .map((p) => ({ ...p, steps: [...p.steps].sort((a, b) => a.start - b.start) }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** Progress on every step, by ref. */
export function stepStates(records: Records): Map<string, StepRec> {
  const out = new Map<string, StepRec>();
  for (const r of Object.values(records)) if (r.k === "step" && !r.del) out.set(ref((r as StepRec).plan, (r as StepRec).step), r as StepRec);
  return out;
}

/** The newest entry that has started (idle too). */
export function latestEntry(records: Records, now: number): EntryRec | null {
  return entries(records).filter((e) => e.start <= now).at(-1) ?? null;
}

const open = (st?: StepRec) => !st || st.status === "todo" || st.status === "paused" || st.status === "doing";
const worked = (st?: StepRec) => st?.status === "doing" || st?.status === "paused" || st?.status === "done";

/**
 * Whether step progress `st` is really what's being done, given the latest entry: one with no
 * entry (started in Backplan) is being done until something else starts.
 */
export function onIt(st: StepRec | undefined, latest: EntryRec | null, r: string): boolean {
  if (!st || st.status !== "doing") return false;
  if (!latest || latest.plan === r) return true;
  return st.entry === null && latest.start <= (st.started ?? Infinity);
}

interface Found { plan: PlanRec; step: PlanStep; st?: StepRec; r: string }

function all(plans: PlanRec[], states: Map<string, StepRec>): Found[][] {
  return plans.map((p) => p.steps.map((s) => { const r = ref(planIdOf(p), s.key); return { plan: p, step: s, st: states.get(r), r }; }));
}

/** The step to offer as Up, as Now's widget offers it (without its undo and "Something else"). */
export function offer(records: Records, now: number): Up | null {
  const plans = livePlans(records, now);
  if (!plans.length) return null;
  const states = stepStates(records);
  const latest = latestEntry(records, now);
  const byPlan = all(plans, states);
  const up = (f: Found, phase: Phase, tap: UpTap, line: string): Up =>
    ({ ref: f.r, plan: planIdOf(f.plan), key: f.step.key, title: f.step.title || "Step", line, phase, tap });
  const time = (f: Found) => (now < f.step.end ? "until " : "due ") + clock(f.step.end, f.plan.tz);

  // being done: the one started last
  const doing = byPlan.flat().filter((f) => onIt(f.st, latest, f.r)).sort((a, b) => (b.st?.started ?? 0) - (a.st?.started ?? 0))[0];
  if (doing) return up(doing, "DOING", "DONE", time(doing));

  // due: a current one before a late one, the latest-starting first
  const due = byPlan.flatMap((list) => {
    const lastWorked = list.findLastIndex((f) => worked(f.st));
    return list.filter((f, i) => mine(f.step) && f.step.start <= now && open(f.st) &&
      (i > lastWorked || f.st?.status === "paused" || f.st?.status === "doing"));
  }).sort((a, b) => (now < a.step.end ? 0 : 1) - (now < b.step.end ? 0 : 1) || b.step.start - a.step.start)[0];
  if (due) {
    const paused = due.st?.status === "paused" || due.st?.status === "doing";
    return up(due, paused ? "PAUSED" : now < due.step.end ? "CURRENT" : "LATE", paused ? "RESUME" : "DO", time(due));
  }

  // nothing due: what comes up next, within reach
  const next = byPlan.flatMap((list) => {
    const lastWorked = list.findLastIndex((f) => worked(f.st));
    return list.filter((f, i) => mine(f.step) && i > lastWorked && f.step.start > now && f.step.start - now <= AHEAD_MS &&
      (!f.st || f.st.status === "todo"));
  }).sort((a, b) => a.step.start - b.step.start)[0];
  return next ? up(next, "NEXT", "DO", "at " + clock(next.step.start, next.plan.tz)) : null;
}

/** Up's words: what picking it does, then the step. */
export function upLabel(u: Up): string {
  switch (u.tap) {
    case "DONE": return `Done: ${u.title}`;
    case "RESUME": return `Back to ${u.title}`;
    default: return u.phase === "NEXT" ? `Start early: ${u.title}` : `Start ${u.title}`;
  }
}

// ---------------------------------------------------------------- activities (FlickRing.groups)

export interface RingAct { id: string; name: string; emoji: string }
export interface RingGroup { name: string; acts: RingAct[] }

/** Natural order for ids like `ph-x:a:12` (the phone sorts by its own row number). */
const byId = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** Activities with a button, in Now's order, grouped in the order each group first comes; at most five groups. */
export function groups(records: Records): RingGroup[] {
  const shown = Object.values(records).filter((r): r is ActRec => r.k === "act" && !r.del && (r as ActRec).show && !(r as ActRec).archived && r.id !== "idle")
    .sort((a, b) => a.pos - b.pos || byId(a.id, b.id));
  const by = new Map<string, RingAct[]>();
  for (const a of shown) {
    const g = a.group.trim();
    if (!by.has(g)) by.set(g, []);
    by.get(g)!.push({ id: a.id, name: a.name, emoji: a.emoji });
  }
  const list = [...by].map(([g, acts]) => ({ name: g || UNGROUPED, acts }));
  if (list.length <= MAX_GROUPS) return list;
  return [...list.slice(0, MAX_GROUPS - 1), { name: MORE, acts: list.slice(MAX_GROUPS - 1).flatMap((g) => g.acts) }];
}

// ---------------------------------------------------------------- the ring as slots (Doing.menu)

export type Pick =
  | { pick: "UP"; ref: string; tap: UpTap }
  | { pick: "ACT"; act: string }
  | { pick: "NOTHING" }
  | { pick: "NOTE"; text?: string }
  | { pick: "FEEL"; feel: number };

export interface Slot {
  label: string;
  /** an emoji or a short mark */
  glyph: string;
  /** an answer, or a folder (a group) with its own eight slots */
  answer?: Pick;
  folder?: (Slot | null)[];
  /** what Up is, for drawing it as the easy one */
  up?: boolean;
}

export interface On { name: string; emoji: string; title: string | null; since: number }

export interface Ring {
  on: On | null;
  up: Up | null;
  groups: RingGroup[];
  slots: (Slot | null)[];
}

export const GLYPH = { play: "▶", done: "✓", nothing: "○", note: "✎" };

/** The slot of the `k`th activity in the group at `groupSlot`. */
export const actSlot = (groupSlot: number, k: number) => (((groupSlot + ACT_OFFSETS[k]) % SLOTS) + SLOTS) % SLOTS;

const empty = (): (Slot | null)[] => Array.from({ length: SLOTS }, () => null);
const glyphOf = (a: RingAct) => a.emoji.trim() || a.name.trim().slice(0, 1).toUpperCase() || "?";

export function slotsFor(up: Up | null, gs: RingGroup[]): (Slot | null)[] {
  const root = empty();
  if (up) root[UP_SLOT] = { label: upLabel(up), glyph: up.tap === "DONE" ? GLYPH.done : GLYPH.play, answer: { pick: "UP", ref: up.ref, tap: up.tap }, up: true };
  gs.slice(0, GROUP_SLOTS.length).forEach((g, gi) => {
    const slot = GROUP_SLOTS[gi];
    const acts = g.acts.slice(0, SLOTS);
    if (!acts.length) return;
    if (acts.length === 1) {
      root[slot] = { label: acts[0].name, glyph: glyphOf(acts[0]), answer: { pick: "ACT", act: acts[0].id } };
      return;
    }
    const folder = empty();
    acts.forEach((a, k) => { folder[actSlot(slot, k)] = { label: a.name, glyph: glyphOf(a), answer: { pick: "ACT", act: a.id } }; });
    root[slot] = { label: g.name, glyph: g.name.slice(0, 1).toUpperCase(), folder };
  });
  root[SPARE_SLOTS[0]] = { label: "Nothing right now", glyph: GLYPH.nothing, answer: { pick: "NOTHING" } };
  root[SPARE_SLOTS[1]] = { label: "Add a note", glyph: GLYPH.note, answer: { pick: "NOTE" } };
  return root;
}

export const FACE_NAMES = ["Awful", "Bad", "Okay", "Good", "Great"];

/** The feeling ring: five faces, 1 (bad) to 5 (good). */
export function feelSlots(): (Slot | null)[] {
  const f = empty();
  FEEL_SLOTS.forEach((s, i) => { f[s] = { label: FACE_NAMES[i], glyph: `face:${i + 1}`, answer: { pick: "FEEL", feel: i + 1 } }; });
  return f;
}

/** What's on: the newest entry, unless it's idle. A step's entry is called by its title. */
export function onNow(records: Records, now: number): On | null {
  const e = latestEntry(records, now);
  if (!e || e.act === "idle") return null;
  const a = records[e.act] as ActRec | undefined;
  let title = e.title;
  if (e.plan) {
    const cut = e.plan.lastIndexOf("/");
    const p = records[planRecId(e.plan.slice(0, cut))] as PlanRec | undefined;
    title = p?.steps.find((s) => s.key === e.plan!.slice(cut + 1))?.title ?? title;
  }
  return { name: a && !a.del ? a.name : "An activity", emoji: a && !a.del ? a.emoji : "", title, since: e.start };
}

export function buildRing(records: Records, now: number): Ring {
  const up = offer(records, now);
  const gs = groups(records);
  return { on: onNow(records, now), up, groups: gs, slots: slotsFor(up, gs) };
}

// ---------------------------------------------------------------- directions

/** Compass angle of the move from a to b on screen (y down): 0 is up, clockwise, 0 to 360. */
export function angle(ax: number, ay: number, bx: number, by: number): number {
  const deg = (Math.atan2(bx - ax, ay - by) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/** Which of the eight slots an angle points at. */
export const sector = (deg: number) => Math.floor(((deg + 22.5) % 360) / 45) % SLOTS;

/** Keys to slots: arrows and the number pad (as laid out, 8 up), whatever NumLock says. */
const KEY_SLOTS: Record<string, number> = {
  ArrowUp: 0, ArrowRight: 2, ArrowDown: 4, ArrowLeft: 6,
  Numpad8: 0, Numpad9: 1, Numpad6: 2, Numpad3: 3, Numpad2: 4, Numpad1: 5, Numpad4: 6, Numpad7: 7,
};
export function keySlot(code: string): number | null {
  return code in KEY_SLOTS ? KEY_SLOTS[code] : null;
}

/** Two arrows pressed together make a diagonal (Up + Right is NE). */
export function arrowsSlot(held: Set<string>): number | null {
  const u = held.has("ArrowUp"), d = held.has("ArrowDown"), l = held.has("ArrowLeft"), r = held.has("ArrowRight");
  if (u && r && !d && !l) return 1;
  if (d && r && !u && !l) return 3;
  if (d && l && !u && !r) return 5;
  if (u && l && !d && !r) return 7;
  return null;
}

/**
 * Slots whose label starts with `letter` (any case), in slot order: one means pick it at once,
 * more means step through them. Up also answers to Enter (see the ring UI).
 */
export function letterSlots(slots: (Slot | null)[], letter: string): number[] {
  const l = letter.toLowerCase();
  if (!/^[\p{L}\d]$/u.test(l)) return [];
  const words = (s: Slot) => (s.up ? s.label.replace(/^(Start early: |Start |Done: |Back to )/, "") : s.label).toLowerCase();
  return slots.map((s, i) => (s && words(s).startsWith(l) ? i : -1)).filter((i) => i >= 0);
}

/** For tests and the ring's ids: the step progress record id of a ref. */
export const stepIdOf = (r: string) => { const cut = r.lastIndexOf("/"); return stepRecId(r.slice(0, cut), r.slice(cut + 1)); };
