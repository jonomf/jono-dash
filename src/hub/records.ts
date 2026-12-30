// The Now hub, as Jono Dash reads it: pure logic only (no fetch, no storage, no clock).
// The contract is hub/PROTOCOL.md in the now-widget repo. Adapted from Backplan's hub.ts.
//
// Jono Dash keeps `act` (name, emoji, colour, group, order, shown, archived), `entry` (act, start,
// extras, people and places, title, context, plan), `moment` (feelings, notes, readings and events: only the
// last week's, for the day's timeline), `plan` and `step` records, plus what the doing ring needs to answer
// like Now: `mood` (name, level, order) and `link` (title, kind, emoji, archived), the words moments use
// (`tag`, `tracker`), and its own `movie`, `movies`, `recipe` and `doc` records (docs/movies.md, docs/cooking.md,
// docs/things.md). Everything
// else in the log (diary days…) is skipped and never stored. It writes only
// through the doing ring (src/logic/doing.ts) and the pages (movies, recipes, trips, inventory, books).

export type StepStatus = "todo" | "doing" | "paused" | "done" | "skipped";
const STATUSES: readonly string[] = ["todo", "doing", "paused", "done", "skipped"];

export interface Rec { k: string; id: string; v: number; dev: string; del?: boolean }
export interface ActRec extends Rec {
  k: "act"; name: string; emoji: string; color: number | null; group: string; parents?: string[];
  /** Now's order of buttons; `show` false is a category-only activity (no button) */
  pos: number; show: boolean; archived: boolean;
}
/** An entry runs until the next one starts. `act` "idle" is doing nothing. `ctx`: its context (a link id). */
export interface EntryRec extends Rec { k: "entry"; act: string; start: number; extras: string[]; title: string | null; ctx: string | null; links: string[]; plan?: string }
/** Something at one moment: a feeling, note, reading of a tracker, or event. `refs`: an event's activity and people. */
export interface MomentRec extends Rec {
  k: "moment"; ts: number; kind: string; title: string; text: string; mood: string | null; entry: string | null;
  tags: string[]; refs: [string, string][]; tracker?: string; value?: string; amount?: number | null;
}
export interface TagRec extends Rec { k: "tag"; name: string; emoji: string }
export interface TrackerRec extends Rec { k: "tracker"; name: string; emoji: string; kind: string; unit: string; preset: string }
/** level 1 (best) to 5 (worst), as in Daylio */
export interface MoodRec extends Rec { k: "mood"; name: string; level: number; emoji: string; pos: number; archived: boolean }
export interface LinkRec extends Rec { k: "link"; title: string; kind: string; emoji: string; archived: boolean }
export interface PlanStep { key: string; title: string; start: number; end: number; kind: string; who: string[] }
export interface PlanRec extends Rec { k: "plan"; name: string; tz: string; deadline: number; state: "active" | "closed"; steps: PlanStep[] }
export interface StepRec extends Rec { k: "step"; plan: string; step: string; status: StepStatus; started: number | null; ended: number | null; entry: string | null }
/** Jono's changes to one movie, whole each time. Id `jonodash:movie:<key>`. */
export interface MovieRec extends Rec { k: "movie"; c: Record<string, unknown> }
/** One piece of the packed list or facts. Id `jonodash:movies:<set>:<i>`. Pieces with the same `at` belong together. */
export interface MoviesRec extends Rec { k: "movies"; set: string; i: number; n: number; at: number; z: string }
/** One recipe, whole each time. Id `jonodash:recipe:<key>`. */
export interface RecipeRec extends Rec { k: "recipe"; c: Record<string, unknown> }
/** A document, or one part of one, whole each time: trips, packing, inventory, books. Id `jonodash:doc:<path>`. */
export interface DocRec extends Rec { k: "doc"; c: Record<string, unknown> }
export type Records = Record<string, Rec>;

export interface HubState {
  /** the last row read, and the epoch it belongs to */
  since: number;
  epoch: number;
  /** newest version of each record kept */
  records: Records;
  /** what this app knew how to keep when it read them (see READS) */
  reads: number;
}
/** Goes up when a kind is added to `keep`: a browser that read the log before then reads it once more from the start. */
export const READS = 7;
export const emptyState = (): HubState => ({ since: 0, epoch: 0, records: {}, reads: READS });

export const PAGE = 500;
export const planRecId = (planId: string) => `backplan:p:${planId}`;
export const stepRecId = (planId: string, key: string) => `backplan:s:${planId}/${key}`;

/** Entries kept whatever their age, newest first: enough for "the last few" and what's on. */
export const KEEP_ENTRIES = 12;
/** Older entries and moments than this are dropped: the day page goes back a week. */
export const KEEP_ENTRY_MS = 8 * 24 * 60 * 60_000;
/** Plans and progress this long past are dropped. */
export const KEEP_PLAN_MS = 60 * 24 * 60 * 60_000;

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
type Obj = Record<string, any>;

// ---------------------------------------------------------------- merging

/** The higher `v` wins; on a tie, the higher `dev`. */
export function newer(a: Rec, b: Rec | undefined): boolean {
  return !b || (a.v !== b.v ? a.v > b.v : a.dev > b.dev);
}

/** What to keep of a record from the log: null when it's of no use here. */
export function keep(raw: unknown, have: Records): Rec | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Obj;
  if (typeof r.id !== "string" || !isNum(r.v) || typeof r.k !== "string") return null;
  const base: Rec = { k: r.k, id: r.id, v: r.v, dev: String(r.dev ?? "") };
  switch (r.k) {
    case "act": {
      if (r.del) return { ...base, del: true };
      const a: ActRec = {
        ...base, k: "act", name: String(r.name ?? ""), emoji: String(r.emoji ?? ""),
        color: isNum(r.color) ? r.color : null, group: typeof r.group === "string" ? r.group.trim() : "",
        pos: isNum(r.pos) ? r.pos : 0, show: r.show !== false, archived: r.archived === true,
      };
      if (Array.isArray(r.parents)) a.parents = strs(r.parents);
      return a;
    }
    case "entry": {
      if (r.del) {
        // a deleted entry keeps its start, so the newest few can still be told apart
        const had = have[r.id] as EntryRec | undefined;
        return had ? ({ ...base, del: true, start: had.start } as Rec) : null;
      }
      if (!isNum(r.start)) return null;
      const e: EntryRec = {
        ...base, k: "entry", act: typeof r.act === "string" ? r.act : "idle", start: r.start,
        extras: strs(r.extras), title: typeof r.title === "string" && r.title.trim() ? r.title : null,
        ctx: typeof r.ctx === "string" && r.ctx ? r.ctx : null,
        links: strs(r.links),
      };
      if (typeof r.plan === "string") e.plan = r.plan;
      return e;
    }
    case "moment": {
      if (r.del) {
        const had = have[r.id] as MomentRec | undefined;
        return had ? ({ ...base, del: true, ts: had.ts } as Rec) : null;
      }
      if (!isNum(r.ts)) return null;
      const m: MomentRec = {
        ...base, k: "moment", ts: r.ts, kind: String(r.kind ?? "note"), title: String(r.title ?? ""), text: String(r.text ?? ""),
        mood: typeof r.mood === "string" ? r.mood : null, entry: typeof r.entry === "string" ? r.entry : null, tags: strs(r.tags),
        refs: (Array.isArray(r.refs) ? r.refs : []).filter((x: unknown): x is [string, string] => Array.isArray(x) && strs(x).length === 2),
      };
      if (typeof r.tracker === "string") Object.assign(m, { tracker: r.tracker, value: String(r.value ?? ""), amount: isNum(r.amount) ? r.amount : null });
      return m;
    }
    case "tag":
      if (r.del) return { ...base, del: true };
      return { ...base, k: "tag", name: String(r.name ?? ""), emoji: String(r.emoji ?? "") } as TagRec;
    case "tracker":
      if (r.del) return { ...base, del: true };
      return { ...base, k: "tracker", name: String(r.name ?? ""), emoji: String(r.emoji ?? ""), kind: String(r.kind ?? ""), unit: String(r.unit ?? ""), preset: String(r.preset ?? "") } as TrackerRec;
    case "plan": {
      if (r.del) return { ...base, del: true };
      if (!Array.isArray(r.steps) || !isNum(r.deadline)) return null;
      const steps: PlanStep[] = r.steps.filter((s: Obj) => s && typeof s.key === "string" && isNum(s.start) && isNum(s.end))
        .map((s: Obj) => ({ key: s.key, title: String(s.title ?? ""), start: s.start, end: s.end, kind: String(s.kind ?? "task"), who: strs(s.who) }));
      return {
        ...base, k: "plan", name: String(r.name ?? "Plan"), tz: typeof r.tz === "string" ? r.tz : "UTC", deadline: r.deadline,
        state: r.state === "closed" ? "closed" : "active", steps,
      } as PlanRec;
    }
    case "step": {
      if (r.del) return { ...base, del: true };
      if (typeof r.plan !== "string" || typeof r.step !== "string") return null;
      return {
        ...base, k: "step", plan: r.plan, step: r.step, status: (STATUSES.includes(r.status) ? r.status : "todo") as StepStatus,
        started: isNum(r.started) ? r.started : null, ended: isNum(r.ended) ? r.ended : null, entry: typeof r.entry === "string" ? r.entry : null,
      } as StepRec;
    }
    case "movie":
    case "doc":
    case "recipe":
      if (r.del) return { ...base, del: true };
      return r.c && typeof r.c === "object" && !Array.isArray(r.c) ? ({ ...base, k: r.k, c: r.c } as MovieRec | RecipeRec | DocRec) : null;
    case "movies":
      if (r.del) return { ...base, del: true };
      if (typeof r.set !== "string" || typeof r.z !== "string" || !isNum(r.i) || !isNum(r.n) || !isNum(r.at)) return null;
      return { ...base, k: "movies", set: r.set, i: r.i, n: r.n, at: r.at, z: r.z } as MoviesRec;
    case "mood": {
      if (r.del) return { ...base, del: true };
      return {
        ...base, k: "mood", name: String(r.name ?? ""), level: isNum(r.level) ? r.level : 3, emoji: String(r.emoji ?? ""),
        pos: isNum(r.pos) ? r.pos : 0, archived: r.archived === true,
      } as MoodRec;
    }
    case "link": {
      if (r.del) return { ...base, del: true };
      return { ...base, k: "link", title: String(r.title ?? ""), kind: String(r.kind ?? "other"), emoji: String(r.emoji ?? ""), archived: r.archived === true } as LinkRec;
    }
    default:
      return null;
  }
}

const planLast = (r: Rec) => (r.del ? r.v : Math.max(r.v, (r as PlanRec).deadline));

/** Take in records from the hub: the newest version of each id wins, whatever order they arrive in. */
export function merge(records: Records, incoming: unknown[]): Records {
  const out = { ...records };
  for (const raw of incoming) {
    const r = keep(raw, out);
    if (r && newer(r, out[r.id])) out[r.id] = r;
  }
  return out;
}

/** Without the moments and photos from before the last week. Also used between pages: a first read passes years of them. */
export function dropOldMoments(records: Records, now: number): Records {
  const since = now - KEEP_ENTRY_MS;
  // (a photo goes with the day it's on; the hub and Drive keep them all)
  const old = (r: Rec) => r.k === "moment" ? !((r as MomentRec).ts > since)
    : r.k === "doc" && r.id.startsWith("jonodash:doc:photos/") && !((r.del ? r.v : Number((r as DocRec).c?.ts)) > since);
  return Object.fromEntries(Object.entries(records).filter(([, r]) => !old(r)));
}

/**
 * Drop what the dashboard will never show, so the browser's storage stays small: entries older
 * than a few days (the newest few are always kept, deleted ones count), and plans long past.
 */
export function prune(all: Records, now: number): Records {
  const records = dropOldMoments(all, now);
  const entries = Object.values(records).filter((r): r is EntryRec => r.k === "entry")
    .sort((a, b) => b.start - a.start || (b.id > a.id ? 1 : -1));
  const keepIds = new Set(entries.slice(0, KEEP_ENTRIES).map((e) => e.id));
  const out: Records = {};
  for (const [id, r] of Object.entries(records)) {
    if (r.k === "entry") {
      if (keepIds.has(id) || (r as EntryRec).start > now - KEEP_ENTRY_MS) out[id] = r;
    } else if (r.k === "plan") {
      if (planLast(r) > now - KEEP_PLAN_MS) out[id] = r;
    } else if (r.k !== "step") out[id] = r;
  }
  // progress goes with its plan; progress on a plan not seen yet is kept while it's recent
  for (const [id, r] of Object.entries(records)) {
    if (r.k !== "step") continue;
    const plan = r.del ? undefined : records[planRecId((r as StepRec).plan)];
    if (plan ? !!out[plan.id] : r.v > now - KEEP_PLAN_MS) out[id] = r;
  }
  return out;
}

export interface Request { key: string; dev: string; push: object[]; since: number; limit: number; epoch: number }
export interface Reply { ok: boolean; error?: string; seq?: number; last?: number; more?: boolean; changes?: unknown[]; epoch?: number; sheetUrl?: string }

/** The next request: `push` first (the doing ring's answers), then read from the cursor. */
export function nextRequest(st: HubState, key: string, dev: string, push: object[] = []): Request {
  return { key, dev, push, since: st.since, limit: PAGE, epoch: st.epoch };
}

/**
 * Take in a good reply. The cursor and epoch are stored together: if the epoch moved on, the hub
 * already answered from the start of its new log, and reading a record again changes nothing.
 */
export function applyReply(st: HubState, reply: Reply): HubState {
  return {
    reads: st.reads,
    records: merge(st.records, reply.changes ?? []),
    since: isNum(reply.seq) ? reply.seq : st.since,
    epoch: isNum(reply.epoch) ? reply.epoch : st.epoch,
  };
}

// ---------------------------------------------------------------- plain words

export type Problem = "key" | "busy" | "offline" | "network" | "not-hub" | "update" | "hub";

export function problemOf(error: string): Problem {
  if (/wrong key/i.test(error)) return "key";
  if (/^busy/i.test(error)) return "busy";
  if (/update this app/i.test(error)) return "update";
  return "hub";
}

/** One calm line. Never includes the URL, the key or what the hub said. */
export function problemText(p: Problem): string {
  switch (p) {
    case "key": return "The hub didn't accept the key. Check it in Settings.";
    case "busy": return "The hub is busy. Trying again shortly.";
    case "offline": return "Offline. Showing what was last synced.";
    case "network": return "Can't reach the hub. Showing what was last synced.";
    case "not-hub": return "The address in Settings answered, but it isn't the Now hub.";
    case "update": return "The hub needs a newer version of this app. Reload the page.";
    case "hub": return "The hub had a problem. Trying again shortly.";
  }
}

export function testText(p: Problem | null): { ok: boolean; text: string } {
  switch (p) {
    case null: return { ok: true, text: "Reached the hub, and it accepted the key." };
    case "key": return { ok: false, text: "Reached the hub, but the key is wrong. Copy it again from Now's Settings, Hub." };
    case "busy": return { ok: true, text: "Reached the hub, and it accepted the key. It's busy right now, so the first sync may take a minute." };
    case "offline": return { ok: false, text: "Could not reach the hub: this device is offline." };
    case "not-hub": return { ok: false, text: "Something answered, but it isn't the hub. The URL should end in /exec." };
    case "network": return { ok: false, text: "Could not reach the hub. Check the URL (it ends in /exec) and that the web app's access is set to Anyone." };
    default: return { ok: false, text: problemText(p) };
  }
}

/** The key only ever goes to a Google Apps Script web app over https. Returns what's wrong, or "". */
export function urlProblem(url: string): string {
  let u: URL;
  try { u = new URL(url); } catch { return "That isn't a web address."; }
  if (u.protocol !== "https:" || u.hostname !== "script.google.com" || u.port || u.username) return "The hub's URL starts with https://script.google.com/.";
  if (!/\/exec$/.test(u.pathname)) return "The hub's URL ends in /exec.";
  return "";
}
