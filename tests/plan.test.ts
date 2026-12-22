import assert from "node:assert/strict";
import { test } from "node:test";
import { activePlan, planView } from "../src/logic/plan.ts";
import { HOUR } from "../src/time.ts";
import { la, LA, recs } from "./fixtures.ts";

const steps = [
  { key: "a", title: "Pack", start: la(9), end: la(9, 30), kind: "task", who: ["me"] },
  { key: "b", title: "Slack", start: la(9, 30), end: la(9, 40), kind: "buffer", who: ["me"] },
  { key: "c", title: "Walk to the station", start: la(9, 40), end: la(10), kind: "leg", who: ["me"] },
  { key: "d", title: "Friend gets ready", start: la(9, 40), end: la(10), kind: "task", who: ["friend"] },
  { key: "e", title: "Train", start: la(10), end: la(11), kind: "leg", who: ["me"] },
  { key: "f", title: "Arrive", start: la(11), end: la(11, 15), kind: "task", who: ["me"] },
];
const plan = (id: string, v: number, extra = {}) => ({ k: "plan", id: `backplan:p:${id}`, v, dev: "bp-1", name: `Plan ${id}`, tz: LA, deadline: la(11, 15), state: "active", steps, ...extra });
const step = (key: string, status: string, v = 10, planId = "p1") => ({ k: "step", id: `backplan:s:${planId}/${key}`, v, dev: "bp-1", plan: planId, step: key, status, started: null, ended: null, entry: null });

test("active plan: active and not stale, the newest if more than one", () => {
  assert.equal(activePlan(recs(plan("p1", 1), plan("p2", 2)), la(9))?.name, "Plan p2");
  assert.equal(activePlan(recs(plan("p1", 1), plan("p2", 2, { state: "closed" })), la(9))?.name, "Plan p1");
  // stale 12 hours after its deadline
  assert.equal(activePlan(recs(plan("p1", 1)), la(11, 15) + 12 * HOUR - 1)?.name, "Plan p1");
  assert.equal(activePlan(recs(plan("p1", 1)), la(11, 15) + 12 * HOUR + 1), null);
  assert.equal(activePlan(recs(), la(9)), null);
});

test("nothing marked yet: no current step, next is the first of mine", () => {
  const r = recs(plan("p1", 1));
  const v = planView(r, activePlan(r, la(8))!, la(8));
  assert.equal(v.current, null);
  assert.equal(v.next?.title, "Pack");
  assert.equal(v.done, 0);
  assert.equal(v.total, 4); // buffer and someone else's step don't count
  assert.equal(v.late, null);
});

test("a step under way is current; next is the next of mine after it", () => {
  const r = recs(plan("p1", 1), step("a", "done"), step("c", "doing"));
  const v = planView(r, activePlan(r, la(9, 45))!, la(9, 45));
  assert.equal(v.current?.title, "Walk to the station");
  assert.equal(v.current?.status, "doing");
  assert.equal(v.next?.title, "Train");
  assert.equal(v.done, 1);
});

test("paused counts as current when nothing is doing", () => {
  const r = recs(plan("p1", 1), step("a", "paused"));
  const v = planView(r, activePlan(r, la(9, 10))!, la(9, 10));
  assert.equal(v.current?.status, "paused");
  assert.equal(v.next?.title, "Walk to the station");
});

test("unmarked steps whose time passed; late when the next one should have begun", () => {
  const r = recs(plan("p1", 1), step("a", "done"));
  const v = planView(r, activePlan(r, la(10, 20))!, la(10, 20));
  assert.equal(v.blocks.find((b) => b.id === "c")?.status, "unmarked");
  assert.equal(v.late?.kind, "late");
  assert.equal(v.late?.block.title, "Walk to the station");
  assert.equal(v.late?.min, 40);
});

test("a step running past its end is 'over'", () => {
  const r = recs(plan("p1", 1), step("a", "doing"));
  const v = planView(r, activePlan(r, la(9, 50))!, la(9, 50));
  assert.equal(v.late?.kind, "over");
  assert.equal(v.late?.min, 20);
});

test("all done: no current, no next; skipped counts as done", () => {
  const r = recs(plan("p1", 1), step("a", "done"), step("c", "skipped"), step("e", "done"), step("f", "done"));
  const v = planView(r, activePlan(r, la(11, 20))!, la(11, 20));
  assert.equal(v.current, null);
  assert.equal(v.next, null);
  assert.equal(v.done, 4);
  assert.equal(v.late, null);
});

test("progress from another plan doesn't leak in; blocks are in the shared shape", () => {
  const r = recs(plan("p1", 1), step("a", "done", 10, "other"));
  const v = planView(r, activePlan(r, la(8))!, la(8));
  assert.equal(v.done, 0);
  for (const b of v.blocks) assert.deepEqual(Object.keys(b).sort(), ["end", "id", "kind", "start", "status", "title"]);
});
