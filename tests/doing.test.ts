// What the doing ring writes, and that it reaches the hub and merges like Now's own records.
// Invented data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HubClient, type Fetch } from "../src/hub/client.ts";
import { batch, enqueue, sent, stamp, type OutRec } from "../src/hub/outbox.ts";
import { merge, newer, type EntryRec, type Records, type StepRec } from "../src/hub/records.ts";
import { answer, contextForNew, finishStep, moodFor, startStep, stepActivity } from "../src/logic/doing.ts";
import { offer } from "../src/logic/ring.ts";
import { la, LA } from "./fixtures.ts";

let v = 9000;
const D = "ph-test01";
const act = (n: number, name: string, group = "", extra: object = {}) =>
  ({ k: "act", id: `${D}:a:${n}`, v: v++, dev: D, name, emoji: "", color: 0, pos: n, show: true, group, archived: false, ...extra });
const entry = (n: number, a: string, start: number, extra: object = {}) =>
  ({ k: "entry", id: `${D}:e:${n}`, v: v++, dev: D, act: a, start, links: [], ctx: null, title: null, extras: [], ...extra });
const mood = (n: number, name: string, level: number, pos: number, extra: object = {}) =>
  ({ k: "mood", id: `${D}:m:${n}`, v: v++, dev: D, name, level, emoji: "", pos, archived: false, ...extra });
const link = (n: number, title: string, kind = "person") => ({ k: "link", id: `${D}:l:${n}`, v: v++, dev: D, title, kind, emoji: "", pos: n, pinned: false, archived: false });
const step = (key: string, h: number, m: number, h2: number, m2: number, extra: object = {}) =>
  ({ key, title: `Step ${key}`, start: la(h, m), end: la(h2, m2), kind: "task", who: ["me"], ...extra });
const STEPS = [step("a", 13, 0, 13, 30), step("b", 13, 30, 14, 0, { kind: "leg", title: "Walk over", who: ["me", "mom"] }), step("c", 14, 0, 15, 0)];
const plan = (steps = STEPS) => ({ k: "plan", id: "backplan:p:trip", v: v++, dev: "bp-test01", name: "Trip", tz: LA, deadline: la(18), state: "active", steps });
const prog = (key: string, status: string, started: number | null, extra: object = {}) =>
  ({ k: "step", id: `backplan:s:trip/${key}`, v: v++, dev: "bp-test01", plan: "trip", step: key, status, started, ended: null, entry: null, ...extra });

const BASE = [
  act(1, "Code", "Work"), act(2, "Chores", "Life"), act(3, "Commute", "Life"), act(4, "Other", "", { show: false }),
  mood(1, "rad", 1, 0), mood(2, "good", 2, 1), mood(3, "meh", 3, 2), mood(4, "bad", 4, 3), mood(5, "awful", 5, 4), mood(6, "great", 1, 5),
  link(1, "Mom"), link(2, "Desk", "place"),
];
const recs = (...raw: object[]): Records => merge({}, [...BASE, ...raw]);
const counter = () => { let n = 0; return { entry: () => `jd-abcdef:e:${++n}`, moment: () => `jd-abcdef:n:${++n}` }; };

test("an activity: a new entry at the flick (ending what's on), context carried, the step being done paused", () => {
  const r = recs(plan(), prog("a", "doing", la(13, 1), { entry: `${D}:e:1` }), entry(1, `${D}:a:2`, la(13, 1), { plan: "trip/a", ctx: `${D}:l:9` }));
  const d = answer(r, { pick: "ACT", act: `${D}:a:1` }, la(13, 10), counter());
  assert.deepEqual(d.out, [
    { k: "entry", id: "jd-abcdef:e:1", act: `${D}:a:1`, start: la(13, 10), links: [], ctx: `${D}:l:9`, title: null, extras: [] },
    { k: "step", id: "backplan:s:trip/a", plan: "trip", step: "a", status: "paused", started: la(13, 1), ended: null, entry: `${D}:e:1` },
  ]);
  assert.equal(d.said, "Started Code");
  // what's on already: nothing changes; hidden, archived or unknown activities can't be picked
  const on = recs(entry(1, `${D}:a:1`, la(13)));
  assert.deepEqual(answer(on, { pick: "ACT", act: `${D}:a:1` }, la(13, 10), counter()).out, []);
  assert.deepEqual(answer(on, { pick: "ACT", act: `${D}:a:4` }, la(13, 10), counter()).out, []);
  assert.deepEqual(answer(on, { pick: "ACT", act: "idle" }, la(13, 10), counter()).out, []);
});

test("Nothing: an idle entry (no context), only when something is on", () => {
  const d = answer(recs(entry(1, `${D}:a:1`, la(13), { ctx: "x" })), { pick: "NOTHING" }, la(13, 10), counter());
  assert.deepEqual(d.out, [{ k: "entry", id: "jd-abcdef:e:1", act: "idle", start: la(13, 10), links: [], ctx: null, title: null, extras: [] }]);
  assert.deepEqual(answer(recs(entry(1, "idle", la(13))), { pick: "NOTHING" }, la(13, 10), counter()).out, []);
  assert.deepEqual(answer(recs(), { pick: "NOTHING" }, la(13, 10), counter()).out, []);
});

test("Up on a step: its entry (step title, plan, Mom for her lane), doing; the step before done", () => {
  const r = recs(plan(), prog("a", "doing", la(13, 1), { entry: `${D}:e:1` }), entry(1, `${D}:a:2`, la(13, 1), { plan: "trip/a" }));
  // at 13:35, a is still being done: Up is Done for a
  assert.equal(offer(r, la(13, 35))!.tap, "DONE");
  // starting b (the next) directly finishes a, as Now's "Next" does
  const d = startStep(r, "trip/b", la(13, 35), counter());
  assert.deepEqual(d.out, [
    { k: "entry", id: "jd-abcdef:e:1", act: `${D}:a:3`, start: la(13, 35), links: [`${D}:l:1`], ctx: null, title: "Walk over", extras: [], plan: "trip/b" },
    { k: "step", id: "backplan:s:trip/a", plan: "trip", step: "a", status: "done", started: la(13, 1), ended: la(13, 35), entry: `${D}:e:1` },
    { k: "step", id: "backplan:s:trip/b", plan: "trip", step: "b", status: "doing", started: la(13, 35), ended: null, entry: "jd-abcdef:e:1" },
  ]);
  // already on: nothing
  const on = merge(r, [prog("b", "doing", la(13, 35), { entry: "x:e:1" }), entry(2, `${D}:a:3`, la(13, 35), { plan: "trip/b" })]);
  assert.deepEqual(startStep(on, "trip/b", la(13, 40), counter()).out, []);
});

test("Up when the step is offered: Doing it, Done, Back to (keeps when it started)", () => {
  const ids = counter();
  // current, nothing on yet
  let r = recs(plan());
  let d = answer(r, { pick: "UP", ref: "trip/a", tap: "DO" }, la(13, 5), ids);
  assert.equal(d.out.length, 2);
  assert.equal((d.out[0] as unknown as EntryRec).act, `${D}:a:2`); // a task goes on Chores
  assert.equal(d.said, "Started Step a");
  // the offer moved on meanwhile: nothing is written
  assert.deepEqual(answer(r, { pick: "UP", ref: "trip/a", tap: "DONE" }, la(13, 5), ids).out, []);
  // Done: the step ends, and its entry with it (idle after)
  r = recs(plan(), prog("a", "doing", la(13, 1), { entry: `${D}:e:1` }), entry(1, `${D}:a:2`, la(13, 1), { plan: "trip/a" }));
  d = answer(r, { pick: "UP", ref: "trip/a", tap: "DONE" }, la(13, 20), counter());
  assert.deepEqual(d.out, [
    { k: "step", id: "backplan:s:trip/a", plan: "trip", step: "a", status: "done", started: la(13, 1), ended: la(13, 20), entry: `${D}:e:1` },
    { k: "entry", id: "jd-abcdef:e:1", act: "idle", start: la(13, 20), links: [], ctx: null, title: null, extras: [] },
  ]);
  // Done when its entry isn't what's on (started in Backplan): only the step
  r = recs(plan(), prog("a", "doing", la(13, 1)), entry(1, `${D}:a:1`, la(12)));
  assert.equal(finishStep(r, "trip/a", la(13, 20), counter()).out.length, 1);
  // paused: Back to it keeps its start
  r = recs(plan(), prog("a", "paused", la(13, 1), { entry: `${D}:e:1` }), entry(1, `${D}:a:2`, la(13, 1), { plan: "trip/a" }), entry(2, `${D}:a:1`, la(13, 5)));
  assert.equal(offer(r, la(13, 10))!.tap, "RESUME");
  d = answer(r, { pick: "UP", ref: "trip/a", tap: "RESUME" }, la(13, 10), counter());
  const s = d.out.find((x) => x.k === "step") as unknown as StepRec;
  assert.deepEqual([s.status, s.started, s.entry], ["doing", la(13, 1), "jd-abcdef:e:1"]);
  assert.equal(d.said, "Back to Step a");
});

test("a step's activity: its own name, the same title before, by kind, Other", () => {
  const r = recs(entry(1, `${D}:a:1`, la(9), { title: "Pack bags" }));
  const st = (title: string, kind = "task") => ({ key: "x", title, start: 0, end: 1, kind, who: ["me"] });
  assert.equal(stepActivity(r, st("code")), `${D}:a:1`);
  assert.equal(stepActivity(r, st("Pack bags")), `${D}:a:1`);
  assert.equal(stepActivity(r, st("Bus", "leg")), `${D}:a:3`);
  assert.equal(stepActivity(r, st("Wait for the call", "wait")), `${D}:a:4`);
  assert.equal(stepActivity(r, st("Tidy")), `${D}:a:2`);
});

test("context is sticky across an idle gap, never on idle", () => {
  const r = recs(entry(1, `${D}:a:1`, la(9), { ctx: "c1" }), entry(2, "idle", la(10)));
  assert.equal(contextForNew(r, `${D}:a:2`, la(11)), "c1");
  assert.equal(contextForNew(r, "idle", la(11)), null);
});

test("feelings: face 5 (good) is Now's best level, first in Now's order; a note goes on what's on", () => {
  const r = recs(entry(1, `${D}:a:1`, la(13)));
  assert.equal(moodFor(r, 5)!.name, "rad");
  assert.equal(moodFor(r, 1)!.name, "awful");
  const d = answer(r, { pick: "FEEL", feel: 4 }, la(13, 10), counter());
  assert.deepEqual(d.out, [{ k: "moment", id: "jd-abcdef:n:1", ts: la(13, 10), kind: "feeling", title: "", text: "", mood: `${D}:m:2`, entry: `${D}:e:1`, tags: [], refs: [], src: null }]);
  const n = answer(r, { pick: "NOTE", text: "  thought  " }, la(13, 10), counter());
  assert.deepEqual(n.out, [{ k: "moment", id: "jd-abcdef:n:1", ts: la(13, 10), kind: "note", title: "", text: "thought", mood: null, entry: `${D}:e:1`, tags: [], refs: [], src: null }]);
  assert.deepEqual(answer(r, { pick: "NOTE", text: " " }, la(13, 10), counter()).out, []);
  // idle: a feeling on its own
  assert.equal((answer(recs(entry(1, "idle", la(13))), { pick: "FEEL", feel: 3 }, la(13, 10), counter()).out[0] as any).entry, null);
});

test("outbox: stamps beat what they replace, newest per id waits, re-versioned when sent", () => {
  const have = merge({}, [prog("a", "doing", 1, { v: 5_000 })]);
  const [s] = stamp([{ k: "step", id: "backplan:s:trip/a" }], have, 1_000, "jd-abcdef");
  assert.equal(s.v, 5_001); // a clock behind the last version still wins
  assert.equal(s.dev, "jd-abcdef");
  let box: OutRec[] = enqueue([], [s]);
  const s2 = { ...s, v: 6_000, status: "done" };
  box = enqueue(box, [s2]);
  assert.deepEqual(box, [s2]);
  const taken = box.slice();
  const pushed = batch(taken, 9_000);
  assert.equal(pushed[0].v, 9_000);
  // queued again while the push was out: it stays
  const s3 = { ...s, v: 9_500 };
  assert.deepEqual(sent(enqueue(box, [s3]), taken), [s3]);
  assert.deepEqual(sent(box, taken), []);
});

// ---------------------------------------------------------------- the write path, end to end

class Mem { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, val: string) { this.m.set(k, val); } removeItem(k: string) { this.m.delete(k); } }
const URL_ = "https://script.google.com/macros/s/TEST/exec";

/** A pretend hub that takes pushes: append-only log, pages, epoch; can be made unreachable or busy. */
function fakeHub(rows: object[]) {
  const log = rows.map((r) => ({ ...r }));
  const sent: any[] = [];
  let down: "" | "network" | "busy" = "";
  const f: Fetch = async (_u, init) => {
    if (down === "network") throw new TypeError("network");
    const body = JSON.parse(String(init.body));
    sent.push(body);
    if (down === "busy") return { text: async () => JSON.stringify({ ok: false, error: "busy, try again" }) };
    for (const r of body.push) log.push({ ...r });
    const since = body.epoch === 0 ? body.since : 0;
    const page = log.slice(since, since + body.limit).map((r, i) => ({ ...r, seq: since + i + 1 }));
    const seq = since + page.length;
    return { text: async () => JSON.stringify({ ok: true, seq, last: log.length, more: seq < log.length, changes: page, epoch: 0 }) };
  };
  return { f, sent, log, set down(x: typeof down) { down = x; } };
}

/** The phone's merge, as PROTOCOL.md says it: for each id the highest v wins (ties: higher dev). */
function phoneTakesIn(log: object[]): Map<string, any> {
  const have = new Map<string, any>();
  for (const r of log as any[]) if (newer(r, have.get(r.id))) have.set(r.id, r);
  return have;
}

test("a pick offline waits in the outbox, shows at once, and is pushed first at the next sync", async () => {
  let now = la(13, 5);
  const hub = fakeHub([...BASE, plan()]);
  let online = true;
  const store = new Mem();
  const c = new HubClient({ store, fetch: hub.f, now: () => now, online: () => online });
  c.connect({ url: URL_, key: "k" });
  await c.sync();
  const dev = c.device();
  assert.match(dev, /^jd-[0-9a-f]{6}$/);

  online = false;
  const recsNow = c.view().records;
  const d = answer(recsNow, offer(recsNow, now)!.tap === "DO" ? { pick: "UP", ref: "trip/a", tap: "DO" } : { pick: "NOTHING" }, now, {
    entry: () => `${dev}:e:${crypto.randomUUID()}`, moment: () => `${dev}:n:${crypto.randomUUID()}`,
  });
  const made = c.record(d.out);
  assert.equal(made.length, 2);
  assert.ok(made.every((r) => r.dev === dev && r.v === now));
  // shown here at once: the step is being done
  assert.equal(offer(c.view().records, now)!.tap, "DONE");
  assert.equal(c.view().waiting, 2);
  assert.equal(await c.sync(), false);
  assert.equal(c.view().problem, "offline");

  // back online a minute later: pushed (re-versioned), then read, in the same request
  online = true;
  now = la(13, 6);
  const before = hub.sent.length;
  assert.equal(await c.sync(), true);
  const req = hub.sent[before];
  assert.equal(req.push.length, 2);
  assert.ok(req.push.every((r: any) => r.v === la(13, 6) && r.dev === dev));
  assert.equal(c.view().waiting, 0);
  // and what's saved here is the hub's version
  assert.equal(c.view().records["backplan:s:trip/a"].v, la(13, 6));

  // the phone takes the log in and agrees: a's entry is on, a is being done, with that entry
  const phone = phoneTakesIn(hub.log);
  const st = phone.get("backplan:s:trip/a");
  assert.equal(st.status, "doing");
  assert.equal(phone.get(st.entry).plan, "trip/a");
});

test("a busy hub or a dropped connection keeps the outbox; nothing is lost or doubled", async () => {
  const now = la(13, 5);
  const hub = fakeHub([...BASE]);
  const c = new HubClient({ store: new Mem(), fetch: hub.f, now: () => now });
  c.connect({ url: URL_, key: "k" });
  await c.sync();
  c.record([{ k: "entry", id: `${c.device()}:e:1`, act: `${D}:a:1`, start: now, links: [], ctx: null, title: null, extras: [] }]);
  hub.down = "busy";
  assert.equal(await c.sync(), false);
  assert.equal(c.view().problem, "busy");
  assert.equal(c.view().waiting, 1);
  hub.down = "network";
  assert.equal(await c.sync(), false);
  assert.equal(c.view().waiting, 1);
  hub.down = "";
  assert.equal(await c.sync(), true);
  assert.equal(c.view().waiting, 0);
  assert.equal(hub.log.filter((r: any) => r.id === `${c.device()}:e:1`).length, 1);
});

test("newest version wins everywhere: a phone edit after the laptop's beats it, and the laptop takes it in", async () => {
  let now = la(13, 5);
  const hub = fakeHub([...BASE, plan()]);
  const c = new HubClient({ store: new Mem(), fetch: hub.f, now: () => now });
  c.connect({ url: URL_, key: "k" });
  await c.sync();
  const ids = { entry: () => `${c.device()}:e:1`, moment: () => `${c.device()}:n:1` };
  c.record(answer(c.view().records, { pick: "UP", ref: "trip/a", tap: "DO" }, now, ids).out);
  await c.sync();
  // the phone marks it done a minute later (its own version, newer)
  now = la(13, 6);
  hub.log.push({ ...prog("a", "done", la(13, 5), { entry: `${c.device()}:e:1` }), v: la(13, 6), dev: D, ended: la(13, 6) });
  await c.sync();
  assert.equal((c.view().records["backplan:s:trip/a"] as StepRec).status, "done");
  assert.equal(phoneTakesIn(hub.log).get("backplan:s:trip/a").status, "done");
  // an older version arriving late changes nothing, on either side
  hub.log.push({ ...prog("a", "paused", la(13, 5)), v: la(13, 5) + 1, dev: "pc-zzzzzz" });
  await c.sync();
  assert.equal((c.view().records["backplan:s:trip/a"] as StepRec).status, "done");
  assert.equal(phoneTakesIn(hub.log).get("backplan:s:trip/a").status, "done");
  // the laptop's whole view equals the phone's for every record it keeps
  const phone = phoneTakesIn(hub.log);
  for (const [id, r] of Object.entries(c.view().records)) assert.equal(r.v, phone.get(id).v, id);
});

test("picking Code while on a named one stays on it; words filed under Other are their own thing", () => {
  let n = 0;
  const ids = { entry: () => `jd-abcdef:e:${++n}`, moment: () => `jd-abcdef:n:${++n}` };
  const act = (i: number, name: string) => ({ k: "act", id: `${D}:a:${i}`, v: v++, dev: D, name, emoji: "", color: 0, pos: i, show: true, group: "G", archived: false });
  const r = recs(act(1, "Code"), act(2, "Other"), entry(1, `${D}:a:1`, la(9), { title: "Star Quest" }));
  assert.deepEqual(answer(r, { pick: "ACT", act: `${D}:a:1` }, la(10), ids), { out: [], said: "Still on: Star Quest" });
  const own = recs(act(1, "Code"), act(2, "Other"), entry(1, `${D}:a:2`, la(9), { title: "fixing the bike" }));
  assert.equal(answer(own, { pick: "ACT", act: `${D}:a:2` }, la(10), ids).out.length, 1);
});
