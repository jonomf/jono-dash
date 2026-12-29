// What Now says: what's on, today's time by group, the last few entries. Pure.
import { planRecId, type ActRec, type EntryRec, type PlanRec, type Records } from "../hub/records.ts";
import { dayStart } from "../time.ts";
import type { Block } from "./block.ts";

export const UNGROUPED = "Ungrouped";

/** Live entries, oldest first (ties by id, so the order is the same everywhere). */
export function entries(records: Records): EntryRec[] {
  return Object.values(records).filter((r): r is EntryRec => r.k === "entry" && !r.del)
    .sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export const actOf = (records: Records, id: string): ActRec | undefined => {
  const a = records[id];
  return a && !a.del && a.k === "act" ? (a as ActRec) : undefined;
};

/** ARGB as a signed 32-bit int, as Now stores it, to CSS. */
export function argbCss(c: number | null | undefined): string | undefined {
  if (typeof c !== "number") return undefined;
  const u = c >>> 0;
  const hex = (u & 0xffffff).toString(16).padStart(6, "0");
  return `#${hex}`;
}

/** What an entry is called: a step's title, the free-written title, else the activity's name. */
export function entryName(records: Records, e: EntryRec): { name: string; emoji: string } {
  const a = actOf(records, e.act);
  const emoji = a?.emoji ?? "";
  if (e.plan) {
    const cut = e.plan.lastIndexOf("/");
    const plan = records[planRecId(e.plan.slice(0, cut))] as PlanRec | undefined;
    const step = plan && !plan.del ? plan.steps.find((s) => s.key === e.plan!.slice(cut + 1)) : undefined;
    if (step?.title) return { name: step.title, emoji };
  }
  if (e.title) return { name: e.title, emoji };
  if (e.act === "idle") return { name: "Nothing", emoji: "" };
  return { name: a?.name || "An activity", emoji };
}

/** Each entry as a block: it runs until the next one starts (the newest until `now`). */
export function entryBlocks(records: Records, now: number): Block[] {
  const list = entries(records).filter((e) => e.start <= now);
  return list.map((e, i) => {
    const running = i === list.length - 1;
    const end = running ? now : list[i + 1].start;
    const { name, emoji } = entryName(records, e);
    const a = actOf(records, e.act);
    return {
      id: e.id, start: e.start, end, title: name, emoji,
      kind: e.act === "idle" ? "idle" : a?.group || UNGROUPED,
      status: running ? "running" : "done", color: argbCss(a?.color),
    };
  });
}

export interface NowOn { block: Block; entry: EntryRec }

/** What's on: the newest entry that has started, unless it's idle. */
export function nowOn(records: Records, now: number): NowOn | null {
  const list = entries(records).filter((e) => e.start <= now);
  const e = list.at(-1);
  if (!e || e.act === "idle") return null;
  const block = entryBlocks(records, now).at(-1)!;
  return { block, entry: e };
}

export interface GroupTotal { group: string; ms: number; color?: string }

/**
 * Time per group between `from` and `to`, as Now counts it: each piece of an entry counts once for
 * every group among its activities (primary and extras); a blank group is "Ungrouped"; idle never
 * counts. Largest first.
 */
export function groupTotals(records: Records, from: number, to: number): GroupTotal[] {
  const list = entries(records);
  const out = new Map<string, GroupTotal>();
  list.forEach((e, i) => {
    if (e.act === "idle") return;
    const end = Math.min(i + 1 < list.length ? list[i + 1].start : to, to);
    const ms = end - Math.max(e.start, from);
    if (ms <= 0) return;
    const groups = new Map<string, string | undefined>();
    for (const id of [e.act, ...e.extras]) {
      if (id === "idle") continue;
      const a = actOf(records, id);
      const g = a?.group || UNGROUPED;
      if (!groups.has(g)) groups.set(g, argbCss(a?.color));
    }
    for (const [g, color] of groups) {
      const t = out.get(g) ?? { group: g, ms: 0, color };
      t.ms += ms;
      t.color ??= color;
      out.set(g, t);
    }
  });
  return [...out.values()].sort((a, b) => b.ms - a.ms || a.group.localeCompare(b.group));
}

/** Clock time logged (not idle) between `from` and `to`, each moment once. */
export function loggedTotal(records: Records, from: number, to: number): number {
  const list = entries(records);
  let sum = 0;
  list.forEach((e, i) => {
    if (e.act === "idle") return;
    const end = Math.min(i + 1 < list.length ? list[i + 1].start : to, to);
    sum += Math.max(0, end - Math.max(e.start, from));
  });
  return sum;
}

export interface Today { from: number; to: number; groups: GroupTotal[]; logged: number }

/** Today's time: from 4am in `tz` (or the 4am before, before 4am) to now. */
export function today(records: Records, now: number, tz: string): Today {
  const from = dayStart(now, tz);
  return { from, to: now, groups: groupTotals(records, from, now), logged: loggedTotal(records, from, now) };
}

/** The last few entries as blocks, newest first. */
export function recent(records: Records, now: number, n = 5): Block[] {
  return entryBlocks(records, now).reverse().slice(0, n);
}
