// Jono Dash glue: the hub's records as calendar tracks (Backplan steps = planned, Now entries =
// what happened), and the small strips the Now and Plan tiles show. The calendar itself
// (src/calendar/*.ts) knows nothing about the hub.
import type { PlanRec, Records } from "../../hub/records.ts";
import { entries, entryBlocks } from "../../logic/now.ts";
import { planIdOf, statusOf } from "../../logic/plan.ts";
import { DAY_START_HOUR } from "../../time.ts";
import type { CalBlock, Track } from "../layout.ts";
import { calendarHTML } from "../render.ts";

export const DAY_PAGE = "./day.html";
/** The day page, on its timeline. */
export const TIMELINE_PAGE = `${DAY_PAGE}#v=timeline`;

/** What happened: Now entries (not idle), each pointing at the plan step it carried out, if any. */
export function actualTrack(records: Records, now: number): Track {
  const plans = new Map(entries(records).filter((e) => e.plan).map((e) => [e.id, e.plan!]));
  const blocks: CalBlock[] = entryBlocks(records, now).filter((b) => b.kind !== "idle")
    .map((b) => ({ ...b, ref: plans.get(b.id) }));
  return { id: "did", label: "Did", role: "actual", blocks };
}

/** What was planned: every Backplan plan's steps, ids "planId/stepKey" (as Now entries name them). */
export function planTrack(records: Records, now: number, only?: PlanRec): Track {
  const plans = only ? [only] : Object.values(records).filter((r): r is PlanRec => r.k === "plan" && !r.del);
  const blocks: CalBlock[] = [];
  for (const p of plans) {
    const id = planIdOf(p);
    for (const s of p.steps) {
      blocks.push({ id: `${id}/${s.key}`, start: s.start, end: s.end, title: s.title || "Step", kind: s.kind, status: statusOf(records, id, s, now) });
    }
  }
  blocks.sort((a, b) => a.start - b.start);
  return { id: "plan", label: "Planned", role: "plan", blocks };
}

export function hubTracks(records: Records, now: number): Track[] {
  return [planTrack(records, now), actualTrack(records, now)];
}

/** A strip that opens the day page when tapped (the whole strip is one big target). */
function linked(inner: string, label: string): string {
  return `<a class="cal-open" href="${DAY_PAGE}" aria-label="${label}">${inner}</a>`;
}

/** Now tile: today's entries since 4am, as a strip. */
export function nowStrip(records: Records, now: number, tz: string): string {
  const did = actualTrack(records, now);
  return linked(calendarHTML({
    view: "strip", tracks: [{ ...did, label: "" }], now, date: now, tz, deviceTz: tz, dayStartHour: DAY_START_HOUR,
    interactive: false, stripHours: 8, label: "Today",
  }), "Today on a timeline: open the day");
}

/** Plan tile: the plan's steps over what was done, around the plan's hours. */
export function planStrip(records: Records, plan: PlanRec, now: number, tz: string, deviceTz = tz): string {
  const pt = planTrack(records, now, plan);
  const from = Math.min(...pt.blocks.map((b) => b.start)), to = Math.max(...pt.blocks.map((b) => b.end));
  const did = actualTrack(records, now);
  const near = { ...did, blocks: did.blocks.filter((b) => b.end > from - 30 * 60_000 && b.start < to + 30 * 60_000) };
  return linked(calendarHTML({
    view: "strip", tracks: [{ ...pt, label: "Plan" }, near], now, date: Number.isFinite(from) ? from : now, tz, deviceTz, dayStartHour: DAY_START_HOUR,
    interactive: false, stripHours: 4, label: "The plan against what you did",
  }), "Planned against done: open the day");
}
