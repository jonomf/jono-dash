// The doing ring: which picks, in which order, in which direction (matching the phone's Flick ring).
// Invented data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { merge, type Records } from "../src/hub/records.ts";
import {
  actSlot, angle, arrowsSlot, buildRing, DIRECTIONS, feelSlots, groups, keySlot, letterSlots, offer, sector, slotsFor, upLabel,
} from "../src/logic/ring.ts";
import { la, LA } from "./fixtures.ts";

let v = 5000;
const D = "ph-test01";
const act = (n: number, name: string, group: string, extra: object = {}) =>
  ({ k: "act", id: `${D}:a:${n}`, v: v++, dev: D, name, emoji: "", color: 0, pos: n, show: true, group, archived: false, ...extra });
const entry = (n: number, a: string, start: number, extra: object = {}) =>
  ({ k: "entry", id: `${D}:e:${n}`, v: v++, dev: D, act: a, start, links: [], ctx: null, title: null, extras: [], ...extra });
const plan = (steps: object[], extra: object = {}) =>
  ({ k: "plan", id: "backplan:p:trip", v: v++, dev: "bp-test01", name: "Trip", tz: LA, deadline: la(18), state: "active", steps, ...extra });
const s = (key: string, h: number, m: number, h2: number, m2: number, extra: object = {}) =>
  ({ key, title: `Step ${key}`, start: la(h, m), end: la(h2, m2), kind: "task", who: ["me"], ...extra });
const prog = (key: string, status: string, started: number | null = null, extra: object = {}) =>
  ({ k: "step", id: `backplan:s:trip/${key}`, v: v++, dev: "bp-test01", plan: "trip", step: key, status, started, ended: null, entry: null, ...extra });

const ACTS = [
  act(1, "Code", "Work"), act(2, "Email", "Work"), act(3, "Walk", "Body"), act(4, "Lunch", "Life"),
  act(5, "Reading", "Play"), act(6, "Nap", "Body"), act(7, "Hidden", "Work", { show: false }), act(8, "Old", "Body", { archived: true }),
];
const recs = (...raw: object[]): Records => merge({}, [...ACTS, ...raw]);
const STEPS = [s("a", 13, 0, 13, 30), s("b", 13, 30, 14, 0), s("slack", 14, 0, 14, 10, { kind: "buffer" }), s("c", 14, 10, 15, 0), s("d", 15, 0, 16, 0, { who: ["friend"] })];

test("groups: Now's order, first appearance, shown and not archived only, at most five", () => {
  assert.deepEqual(groups(recs()).map((g) => [g.name, g.acts.map((a) => a.name)]), [
    ["Work", ["Code", "Email"]], ["Body", ["Walk", "Nap"]], ["Life", ["Lunch"]], ["Play", ["Reading"]],
  ]);
  const many = merge({}, ["A", "B", "C", "D", "E", "F", ""].map((g, i) => act(20 + i, `x${i}`, g)));
  assert.deepEqual(groups(many).map((g) => g.name), ["A", "B", "C", "D", "More"]);
  assert.deepEqual(groups(many).at(-1)!.acts.map((a) => a.name), ["x4", "x5", "x6"]);
  assert.deepEqual(groups(merge({}, [act(1, "Solo", "  ")])).map((g) => g.name), ["Ungrouped"]);
});

test("slots: Up north, groups clockwise from NE, Nothing west, Note north-west", () => {
  const r = buildRing(recs(plan(STEPS)), la(13, 5));
  const names = r.slots.map((x) => x?.label ?? null);
  assert.deepEqual(names, ["Start Step a", "Work", "Body", "Lunch", "Reading", null, "Nothing right now", "Add a note"]);
  // a group of one is the activity itself; a group is a folder with the first activity straight on
  assert.deepEqual(r.slots[3]!.answer, { pick: "ACT", act: `${D}:a:4` });
  const work = r.slots[1]!.folder!;
  assert.equal(work[1]!.label, "Code");
  assert.equal(work[actSlot(1, 1)]!.label, "Email");
  assert.equal(actSlot(1, 1), 7); // NE - 2 = NW: a clear turn away
  assert.deepEqual(r.slots[0]!.answer, { pick: "UP", ref: "trip/a", tap: "DO" });
  assert.equal(r.slots[0]!.up, true);
  // no plan: north is empty, everything else stays where it was
  const none = slotsFor(null, groups(recs()));
  assert.equal(none[0], null);
  assert.equal(none[6]!.label, "Nothing right now");
});

test("act offsets inside a group match the phone's", () => {
  // Flick Doing.ACT_OFFSETS = 0, -2, 2, 4, -3, 3, -1, 1 around the group's direction
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((k) => actSlot(2, k)), [2, 0, 4, 6, 7, 5, 1, 3]);
});

test("feeling ring: faces bad to good from W round to E over the top", () => {
  const f = feelSlots();
  assert.deepEqual(f.map((x) => (x?.answer?.pick === "FEEL" ? x.answer.feel : null)), [3, 4, 5, null, null, null, 1, 2]);
});

test("directions: angles and sectors as on the phone (0 is up, clockwise)", () => {
  assert.equal(sector(angle(0, 0, 0, -10)), 0);
  assert.equal(sector(angle(0, 0, 10, -10)), 1);
  assert.equal(sector(angle(0, 0, 10, 0)), 2);
  assert.equal(sector(angle(0, 0, 0, 10)), 4);
  assert.equal(sector(angle(0, 0, -10, 0)), 6);
  assert.equal(sector(angle(0, 0, -10, -10)), 7);
  assert.equal(sector(359), 0);
  assert.equal(sector(22.4), 0);
  assert.equal(sector(22.6), 1);
  assert.deepEqual(DIRECTIONS, ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]);
});

test("keys: arrows, number pad as laid out, two arrows for a diagonal", () => {
  assert.equal(keySlot("ArrowUp"), 0);
  assert.equal(keySlot("ArrowLeft"), 6);
  assert.equal(keySlot("Numpad9"), 1);
  assert.equal(keySlot("Numpad1"), 5);
  assert.equal(keySlot("Numpad7"), 7);
  assert.equal(keySlot("Numpad5"), null);
  assert.equal(keySlot("Digit8"), null);
  assert.equal(arrowsSlot(new Set(["ArrowUp", "ArrowRight"])), 1);
  assert.equal(arrowsSlot(new Set(["ArrowDown", "ArrowLeft"])), 5);
  assert.equal(arrowsSlot(new Set(["ArrowUp"])), null);
});

test("first letters: one match picks, several step through; Up by the step's own words", () => {
  const slots = buildRing(recs(plan(STEPS)), la(13, 5)).slots;
  assert.deepEqual(letterSlots(slots, "w"), [1]);
  assert.deepEqual(letterSlots(slots, "n"), [6]);
  assert.deepEqual(letterSlots(slots, "s"), [0]); // "Step a", not "Start"
  assert.deepEqual(letterSlots(slots, "R"), [4]);
  assert.deepEqual(letterSlots(slots, "a"), [7]);
  assert.deepEqual(letterSlots(slots, " "), []);
});

test("offer: current, then doing (Done), late, paused (Back to), next, buffer and others' steps never", () => {
  const p = plan(STEPS);
  // before anything is due: the first step, early
  let o = offer(recs(p), la(12, 0))!;
  assert.deepEqual([o.ref, o.phase, o.tap, o.line], ["trip/a", "NEXT", "DO", "at 1:00 pm"]);
  assert.equal(upLabel(o), "Start early: Step a");
  // its time
  o = offer(recs(p), la(13, 5))!;
  assert.deepEqual([o.phase, o.tap, o.line], ["CURRENT", "DO", "until 1:30 pm"]);
  // being done, from this entry
  o = offer(recs(p, prog("a", "doing", la(13, 2), { entry: `${D}:e:1` }), entry(1, `${D}:a:1`, la(13, 2), { plan: "trip/a" })), la(13, 10))!;
  assert.deepEqual([o.ref, o.phase, o.tap], ["trip/a", "DOING", "DONE"]);
  assert.equal(upLabel(o), "Done: Step a");
  // switched to something else elsewhere without pausing: it shows as paused
  o = offer(recs(p, prog("a", "doing", la(13, 2), { entry: `${D}:e:1` }), entry(1, `${D}:a:1`, la(13, 2), { plan: "trip/a" }), entry(2, `${D}:a:4`, la(13, 8))), la(13, 10))!;
  assert.deepEqual([o.ref, o.phase, o.tap], ["trip/a", "PAUSED", "RESUME"]);
  assert.equal(upLabel(o), "Back to Step a");
  // a's time is over, nothing marked: b is current (latest-starting current first)
  o = offer(recs(p), la(13, 40))!;
  assert.deepEqual([o.ref, o.phase], ["trip/b", "CURRENT"]);
  // in the buffer's time: b is late (the buffer isn't offered)
  o = offer(recs(p), la(14, 5))!;
  assert.deepEqual([o.ref, o.phase, o.line], ["trip/b", "LATE", "due 2:00 pm"]);
  // a friend's step isn't offered; after c is done there's nothing
  assert.equal(offer(recs(p, prog("c", "done", la(14, 10))), la(15, 10)), null);
  // a plan stale 12 h after its deadline isn't offered
  assert.equal(offer(recs(p), la(18) + 12 * 3_600_000 + 1), null);
  assert.equal(offer(recs(plan(STEPS, { state: "closed" })), la(13, 5)), null);
});

test("what's on, for the middle of the ring", () => {
  const r = buildRing(recs(plan(STEPS), entry(1, `${D}:a:1`, la(13, 2), { plan: "trip/a" })), la(13, 10));
  assert.deepEqual(r.on, { name: "Code", emoji: "", title: "Step a", since: la(13, 2) });
  assert.equal(buildRing(recs(entry(1, "idle", la(13))), la(13, 10)).on, null);
});
