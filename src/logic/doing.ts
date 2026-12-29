// What a pick on the doing ring writes to the hub: the same records Now writes for the same tap on
// its widget (now-widget Store.tap, Store.startStep / finishStep, PlanSteps.start / done / pauses,
// Store.addMoment). Pure: the caller gives the clock, the device id and fresh ids, and stamps and
// sends what comes back (src/hub/outbox.ts).
//
// Records here have no `v` and `dev` yet. Entry and moment ids are `<device>:e:<uuid>` and
// `<device>:n:<uuid>`; step progress ids are `backplan:s:<plan>/<step>`, the same from every device,
// so the newest version wins.
import type { ActRec, EntryRec, LinkRec, MoodRec, PlanStep, Records, StepRec, StepStatus } from "../hub/records.ts";
import { latestEntry, livePlans, offer, planIdOf, ref, stepIdOf, stepStates, type Pick as RingPick } from "./ring.ts";

export type Out = Record<string, unknown> & { k: string; id: string };

export interface Ids { entry: () => string; moment: () => string }

export interface Done {
  /** records to stamp and send (none: nothing changed) */
  out: Out[];
  /** a few words for the confirmation */
  said: string;
}

const NOTHING = (said: string): Done => ({ out: [], said });

/** Context is sticky: a new entry carries the context of the last non-idle entry; idle never has one. */
export function contextForNew(records: Records, act: string, now: number): string | null {
  if (act === "idle") return null;
  const list = Object.values(records).filter((r): r is EntryRec => r.k === "entry" && !r.del && (r as EntryRec).start <= now && (r as EntryRec).act !== "idle")
    .sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1));
  return list.at(-1)?.ctx ?? null;
}

export function entryRec(id: string, act: string, start: number, o: { links?: string[]; ctx?: string | null; title?: string | null; plan?: string } = {}): Out {
  const rec: Out = {
    k: "entry", id, act, start, links: [...new Set(o.links ?? [])].sort(), ctx: o.ctx ?? null,
    title: o.title ?? null, extras: [],
  };
  if (o.plan) rec.plan = o.plan;
  return rec;
}

export function stepOut(s: Pick2<StepRec>): Out {
  return { k: "step", id: stepIdOf(ref(s.plan, s.step)), plan: s.plan, step: s.step, status: s.status, started: s.started, ended: s.ended, entry: s.entry };
}
type Pick2<T> = Pick<T, Extract<keyof T, "plan" | "step" | "status" | "started" | "ended" | "entry">>;

type State = Pick2<StepRec>;
const st = (r: StepRec): State => ({ plan: r.plan, step: r.step, status: r.status, started: r.started, ended: r.ended, entry: r.entry });

/** After a switch to an entry for step `forRef` (null: outside any plan, or idle): every other step being done is paused. */
export function pauses(records: Records, forRef: string | null): Out[] {
  return [...stepStates(records)].filter(([r, s]) => s.status === "doing" && r !== forRef).sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, s]) => stepOut({ ...st(s), status: "paused" }));
}

/** An activity that may be picked: one with a button. */
export function pickable(records: Records, id: string): ActRec | null {
  const a = records[id] as ActRec | undefined;
  return a && a.k === "act" && !a.del && a.show && !a.archived && id !== "idle" ? a : null;
}

const acts = (records: Records) => Object.values(records).filter((r): r is ActRec => r.k === "act" && !r.del && !(r as ActRec).archived);

/**
 * The activity a step's entry goes on (PlanSteps.activity): one named like the step, else the one the
 * same title was last logged as, else by kind (a leg is Commute, else Chores), else Other, else the
 * first button. (Now also runs its keyword rules on the title; those live on the phone only.)
 */
export function stepActivity(records: Records, step: PlanStep): string | null {
  const list = acts(records).sort((a, b) => a.pos - b.pos);
  const named = (n: string) => list.find((a) => a.name.trim().toLowerCase() === n.toLowerCase())?.id;
  const title = step.title.trim();
  const byName = title ? named(title) : undefined;
  if (byName) return byName;
  const before = Object.values(records).filter((r): r is EntryRec => r.k === "entry" && !r.del && (r as EntryRec).title?.trim().toLowerCase() === title.toLowerCase() && (r as EntryRec).act !== "idle")
    .sort((a, b) => b.start - a.start)[0];
  if (before && records[before.act] && !records[before.act].del) return before.act;
  const byKind = step.kind === "leg" ? named("Commute") ?? named("Chores") : step.kind === "wait" ? undefined : named("Chores");
  return byKind ?? named("Other") ?? list.find((a) => a.show)?.id ?? null;
}

export const MOM_NAMES = ["mom", "momma"];

/** The person link for a step with the `mom` lane: the one titled Mom or Momma; never a new one. */
export function momLink(records: Records, step: PlanStep): string | null {
  if (!step.who.some((w) => MOM_NAMES.includes(w.trim().toLowerCase()))) return null;
  const links = Object.values(records).filter((r): r is LinkRec => r.k === "link" && !r.del && (r as LinkRec).kind === "person" && !(r as LinkRec).archived);
  for (const n of MOM_NAMES) {
    const l = links.filter((x) => x.title.trim().toLowerCase() === n).sort((a, b) => (a.id < b.id ? -1 : 1))[0];
    if (l) return l.id;
  }
  return null;
}

/** The mood for a face: face 1 (bad) to 5 (good) is Now's level 5 (worst) to 1 (best); the first of that level in Now's order. */
export function moodFor(records: Records, face: number): MoodRec | null {
  const level = 6 - face;
  return Object.values(records).filter((r): r is MoodRec => r.k === "mood" && !r.del && !(r as MoodRec).archived && (r as MoodRec).level === level)
    .sort((a, b) => a.pos - b.pos || a.id.localeCompare(b.id, "en", { numeric: true }))[0] ?? null;
}

// ---------------------------------------------------------------- the picks

/** Doing a step (Store.beginStep + PlanSteps.start): its entry starts now; the step before is finished, any other paused. */
export function startStep(records: Records, r: string, now: number, ids: Ids): Done {
  const plans = livePlans(records, now);
  const p = plans.find((x) => x.steps.some((s) => ref(planIdOf(x), s.key) === r));
  const step = p?.steps.find((s) => ref(planIdOf(p), s.key) === r);
  if (!p || !step) return NOTHING("That plan isn't live any more.");
  const states = stepStates(records);
  const latest = latestEntry(records, now);
  if (latest?.plan === r && states.get(r)?.status === "doing") return NOTHING(`Already on: ${step.title}`);

  const act = stepActivity(records, step);
  if (!act) return NOTHING("Now has no activities yet.");
  const id = ids.entry();
  const mom = momLink(records, step);
  const entry = entryRec(id, act, now, { links: mom ? [mom] : [], ctx: contextForNew(records, act, now), title: step.title, plan: r });

  const pid = planIdOf(p);
  const order = new Map(p.steps.map((s, i) => [s.key, i]));
  const at = order.get(step.key)!;
  const out: Out[] = [entry];
  [...states].filter(([x]) => x !== r).sort(([a], [b]) => (a < b ? -1 : 1)).forEach(([, o]) => {
    const before = o.plan === pid && (order.get(o.step) ?? Infinity) < at;
    if (before && (o.status === "doing" || o.status === "paused")) out.push(stepOut({ ...st(o), status: "done", ended: now }));
    else if (o.status === "doing") out.push(stepOut({ ...st(o), status: "paused" }));
  });
  const had = states.get(r);
  const resumed = !!had && (had.status === "paused" || had.status === "doing");
  out.push(stepOut({ plan: pid, step: step.key, status: "doing", started: resumed ? had!.started ?? now : now, ended: null, entry: id }));
  return { out, said: `${resumed ? "Back to" : "Started"} ${step.title}` };
}

/** Done (Store.finishStep): the step ends now; if its entry is what's on, nothing is on after it. */
export function finishStep(records: Records, r: string, now: number, ids: Ids, status: Extract<StepStatus, "done" | "skipped"> = "done"): Done {
  const plans = livePlans(records, now);
  const p = plans.find((x) => x.steps.some((s) => ref(planIdOf(x), s.key) === r));
  const step = p?.steps.find((s) => ref(planIdOf(p), s.key) === r);
  if (!p || !step) return NOTHING("That plan isn't live any more.");
  const had = stepStates(records).get(r);
  if (had?.status === "done" || had?.status === "skipped") return NOTHING(`Already done: ${step.title}`);
  const base: State = had ? st(had) : { plan: planIdOf(p), step: step.key, status: "todo", started: null, ended: null, entry: null };
  const out: Out[] = [stepOut({ ...base, status, ended: now })];
  const latest = latestEntry(records, now);
  if (latest && latest.plan === r && latest.act !== "idle") out.push(entryRec(ids.entry(), "idle", now));
  return { out, said: `Done: ${step.title}` };
}

/** What a pick writes. Up only counts if it's still the offer the ring showed (same step, same tap). */
export function answer(records: Records, p: RingPick, now: number, ids: Ids): Done {
  switch (p.pick) {
    case "UP": {
      const o = offer(records, now);
      if (!o || o.ref !== p.ref || o.tap !== p.tap) return NOTHING("The plan changed meanwhile. Nothing was changed.");
      return o.tap === "DONE" ? finishStep(records, o.ref, now, ids) : startStep(records, o.ref, now, ids);
    }
    case "ACT": {
      const a = pickable(records, p.act);
      if (!a) return NOTHING("That activity isn't there any more.");
      const latest = latestEntry(records, now);
      // Answering "what are you doing?" with what's on already changes nothing. (Now's own button
      // would turn it off; on the ring that's what Nothing is for.)
      // A title that only says which one it is (which game) is still that activity; words filed under
      // Other, and a plan's step, are a thing of their own. The same as Now's own buttons.
      const own = !!latest?.title && (!!latest.plan || a.name.trim().toLowerCase() === "other");
      if (latest && latest.act === a.id && !own) return NOTHING(`Still on: ${latest.title || a.name}`);
      const e = entryRec(ids.entry(), a.id, now, { ctx: contextForNew(records, a.id, now) });
      return { out: [e, ...pauses(records, null)], said: `Started ${a.name}` };
    }
    case "NOTHING": {
      const latest = latestEntry(records, now);
      if (!latest || latest.act === "idle") return NOTHING("Nothing was on.");
      return { out: [entryRec(ids.entry(), "idle", now), ...pauses(records, null)], said: "Nothing on now" };
    }
    case "FEEL": {
      const m = moodFor(records, p.feel);
      if (!m) return NOTHING("Now has no feeling for that face.");
      const latest = latestEntry(records, now);
      const on = latest && latest.act !== "idle" ? latest.id : null;
      return { out: [moment(ids.moment(), now, "feeling", "", m.id, on)], said: `Feeling: ${m.name}` };
    }
    case "NOTE": {
      const text = (p.text ?? "").trim();
      if (!text) return NOTHING("No note.");
      const latest = latestEntry(records, now);
      const on = latest && latest.act !== "idle" ? latest.id : null;
      return { out: [moment(ids.moment(), now, "note", text, null, on)], said: "Note saved" };
    }
  }
}

export function moment(id: string, ts: number, kind: "note" | "feeling", text: string, mood: string | null, entry: string | null): Out {
  return { k: "moment", id, ts, kind, title: "", text, mood, entry, tags: [], refs: [], src: null };
}
