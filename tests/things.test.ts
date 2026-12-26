import assert from "node:assert/strict";
import { test } from "node:test";
import type { Records } from "../src/hub/records.ts";
import { books, loans, readSeries, series } from "../src/logic/books.ts";
import { docs, patch, readThings, remove, thingRecords, type Obj } from "../src/logic/docs.ts";
import { freeId, placeId, places, things, toConfirm } from "../src/logic/inventory.ts";
import { current, directions, instant, isDone, lines, linesFor, nextLeg, phaseOf, progress, trips, usual } from "../src/logic/trips.ts";
import { dayWords, inDays } from "../src/things/words.ts";

// all invented
const FILE: Obj = {
  kind: "jono-things", at: "2026-06-01T00:00:00.000Z",
  docs: {
    inventory: { lamp: { name: "Test Lamp", status: "active", place: "Moon Base", placeAt: "2026-05-01" }, kite: { name: "Kite", status: "want" } },
    places: { "moon base": { name: "Moon Base" } },
    trips: { t1: { name: "Moon trip", start: "2026-06-09", end: "2026-06-12", from: "Earth", to: "Moon", sets: { cold: true },
      legs: { a: { type: "flight", title: "MB 1", from: "SFO", to: "BOS", dep: "2026-06-12T09:00", arr: "2026-06-12T17:30" } },
      todo: { x: { t: "Wave", o: 1 } }, pack: { hat: { n: "Hat", sec: "Clothes", p: true } } } },
    packing: { usual: { secs: ["Clothes"], cities: ["Moon"], sets: { cold: { l: "Cold", o: 1 }, warm: { l: "Warm", o: 2 } },
      items: { hat: { n: "Hat", sec: "Clothes", o: 1 }, lamp: { n: "Lamp", sec: "Etc", inv: "lamp", o: 2, set: "cold" }, fan: { n: "Fan", sec: "Etc", set: "warm", o: 3 }, bed: { n: "Make the bed", sec: "Etc", ht: true, o: 4 } } } },
    books: { b1: { t: "Pretend One", a: "A. Writer", st: "read", ser: "Pretend", n: 1 }, b2: { t: "Pretend Two", a: "A. Writer", st: "reading", ser: "Pretend", n: 2, due: "2026-06-20" } },
  },
};
let v = Date.parse("2026-06-02T00:00:00Z");
const add = (r: Records, out: object[]): Records => { const n = { ...r } as any; for (const x of out as any[]) { v++; if (!n[x.id] || (x.v ?? v) > n[x.id].v) n[x.id] = { dev: "t", v, ...x }; } return n; };
const load = (r: Records = {}) => add(r, thingRecords(readThings(JSON.stringify(FILE)), r));

test("a things file: read, loaded once, and never over newer changes or removed things", () => {
  assert.throws(() => readThings("{}"));
  assert.throws(() => readThings("nope"));
  let r = load();
  assert.equal(docs(r, "inventory").lamp.place, "Moon Base");
  assert.equal(thingRecords(readThings(JSON.stringify(FILE)), r).length, 0);
  r = add(r, patch(r, "inventory", "lamp", { place: "Mars" }));
  r = add(r, remove(r, "books", "b1"));
  r = load(r);
  assert.equal(docs(r, "inventory").lamp.place, "Mars");
  assert.equal(docs(r, "books").b1, undefined);
});

test("two devices ticking different lines keep both ticks", () => {
  const r = load();
  const one = patch(r, "trips", "t1", { pack: { hat: { h: true } } }), two = patch(r, "trips", "t1", { pack: { lamp: { p: true } } });
  const p = docs(add(add(r, one), two), "trips").t1.pack;
  assert.equal(p.hat.h, true);
  assert.equal(p.hat.n, "Hat");
  assert.equal(p.lamp.p, true);
});

test("the packing list: sets, directions and progress", () => {
  const r = load(), t = trips(r)[0], u = usual(r), names = (p: "go" | "back") => linesFor(lines(t, u), p).map((l) => l.n);
  assert.deepEqual(names("go"), ["Hat", "Lamp"]);
  assert.deepEqual(names("back"), ["Hat", "Make the bed"]);
  assert.deepEqual(progress(t, u, "go"), { done: 1, of: 2 });
  assert.equal(isDone(lines(t, u)[0], "back"), false);
  assert.equal(phaseOf(t, "2026-06-09"), "go");
  assert.equal(phaseOf(t, "2026-06-10"), "back");
  assert.deepEqual(directions(t), { go: "Earth → Moon", back: "Moon → Earth" });
  assert.equal(current([t], "2026-07-01"), t);
});

test("travel times are in the airport's own time zone", () => {
  const all = trips(load());
  assert.equal(instant("2026-06-12T17:30", "BOS", "UTC") - instant("2026-06-12T09:00", "SFO", "UTC"), 5.5 * 3_600_000);
  assert.equal(nextLeg(all, Date.UTC(2026, 5, 12, 15, 59), "UTC")?.leg.title, "MB 1");
  assert.equal(nextLeg(all, Date.UTC(2026, 5, 12, 16, 1), "UTC"), null);
});

test("inventory: places once each, spots to confirm, free ids", () => {
  const r = add(load(), patch(load(), "places", placeId("Attic"), { name: "Attic" })), all = things(r);
  assert.deepEqual(places(all, r), ["Attic", "Moon Base"]);
  const lamp = all.find((t) => t.k === "lamp")!;
  assert.equal(toConfirm(lamp, "2026-06-01"), false);
  assert.equal(toConfirm(lamp, "2027-06-01"), true);
  assert.equal(freeId("Test Lamp!", { "test-lamp": 1 }), "test-lamp-2");
});

test("books: loans, series, and a series as typed", () => {
  const all = books(load());
  assert.deepEqual(loans(all).map((b) => b.k), ["b2"]);
  assert.deepEqual(series(all).map((s) => [s.name, s.books.length]), [["Pretend", 2]]);
  assert.deepEqual(readSeries("Pretend #2"), { ser: "Pretend", n: 2 });
  assert.deepEqual(readSeries("Pretend"), { ser: "Pretend", n: null });
});

test("days in words", () => {
  assert.equal(dayWords("2026-06-12", "2026-06-10", true), "Fri Jun 12");
  assert.equal(dayWords("2027-01-02", "2026-06-10"), "Jan 2, 2027");
  assert.equal(inDays("2026-06-12T09:00", "2026-06-10"), "in 2 days");
});
