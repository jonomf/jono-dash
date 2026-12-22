// The active Backplan plan as the hub has it: which step is on, which is next, how far along.
// Pure. Rules from PROTOCOL.md "Plans and progress" and Backplan's progress.ts.
import { stepRecId, type PlanRec, type PlanStep, type Records, type StepRec, type StepStatus } from "../hub/records.ts";
import { HOUR, MIN } from "../time.ts";
import type { Block } from "./block.ts";

/** "unmarked": its time has passed and nobody marked it. */
export type ViewStatus = StepStatus | "unmarked";

export const STATUS_LABEL: Record<ViewStatus, string> = {
  todo: "Not started", doing: "In progress", paused: "Paused", done: "Done", skipped: "Skipped", unmarked: "Unmarked",
};

/** A plan is stale 12 hours after its deadline: nothing offers it any more. */
export const STALE_MS = 12 * HOUR;
export const isStale = (p: PlanRec, now: number) => now > p.deadline + STALE_MS;

/** Steps someone could be asked to do: mine, and not slack. */
export const offered = (s: { kind: string; who: string[] }) => s.kind !== "buffer" && s.who.includes("me");

/** The plan under way: active, not stale, the newest version if (wrongly) more than one is. */
export function activePlan(records: Records, now: number): PlanRec | null {
  const live = Object.values(records).filter((r): r is PlanRec =>
    r.k === "plan" && !r.del && (r as PlanRec).state === "active" && !isStale(r as PlanRec, now));
  live.sort((a, b) => b.v - a.v || (b.id > a.id ? 1 : -1));
  return live[0] ?? null;
}

export const planIdOf = (p: PlanRec) => p.id.replace(/^backplan:p:/, "");

export function stepRec(records: Records, planId: string, key: string): StepRec | undefined {
  const r = records[stepRecId(planId, key)];
  return r && !r.del ? (r as StepRec) : undefined;
}

export function statusOf(records: Records, planId: string, s: PlanStep, now: number): ViewStatus {
  const st = stepRec(records, planId, s.key)?.status ?? "todo";
  return st === "todo" && offered(s) && s.end <= now ? "unmarked" : st;
}

export interface PlanView {
  plan: PlanRec;
  /** every step as a block, in time order, with its status (the plan's own times) */
  blocks: Block[];
  /** the step under way (doing, else paused) */
  current: Block | null;
  /** the next of my steps still to do after the current one (or after the last marked one) */
  next: Block | null;
  /** my steps done or skipped, of my steps */
  done: number;
  total: number;
  late: { kind: "over" | "paused" | "late"; block: Block; min: number } | null;
}

const finished = (s: string) => s === "done" || s === "skipped";

export function planView(records: Records, plan: PlanRec, now: number, grace = 5 * MIN): PlanView {
  const id = planIdOf(plan);
  const steps = [...plan.steps].sort((a, b) => a.start - b.start);
  const blocks: Block[] = steps.map((s) => ({
    id: s.key, start: s.start, end: s.end, title: s.title || "Step", kind: s.kind, status: statusOf(records, id, s, now),
  }));
  const mine = blocks.filter((_, i) => offered(steps[i]));
  const current = mine.find((b) => b.status === "doing") ?? mine.find((b) => b.status === "paused") ?? null;
  const marked = (b: Block) => b.status !== "todo" && b.status !== "unmarked";
  const after = current ? mine.indexOf(current) : mine.findLastIndex(marked);
  const next = mine.slice(after + 1).find((b) => !finished(b.status) && b.status !== "doing" && b.status !== "paused") ?? null;
  const done = mine.filter((b) => finished(b.status)).length;

  const min = (t: number) => Math.round((now - t) / MIN);
  let late: PlanView["late"] = null;
  for (const [st, kind] of [["doing", "over"], ["paused", "paused"]] as const) {
    const b = mine.find((x) => x.status === st && x.end <= now - grace);
    if (b) { late = { kind, block: b, min: min(b.end) }; break; }
  }
  if (!late) {
    const b = mine.slice(mine.findLastIndex(marked) + 1)[0];
    if (b && b.start <= now - grace) late = { kind: "late", block: b, min: min(b.start) };
  }
  return { plan, blocks, current, next, done, total: mine.length, late };
}
