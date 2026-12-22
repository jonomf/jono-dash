import assert from "node:assert/strict";
import { test } from "node:test";
import { entryBlocks, groupTotals, nowOn, recent, today } from "../src/logic/now.ts";
import { HOUR, MIN } from "../src/time.ts";
import { entry, la, LA, recs, TOKYO } from "./fixtures.ts";

const C = "ph-aaaaaa:a:1", W = "ph-aaaaaa:a:2", L = "ph-aaaaaa:a:3", R = "ph-aaaaaa:a:4";
const total = (t: { groups: { group: string; ms: number }[] }, g: string) => t.groups.find((x) => x.group === g)?.ms ?? 0;

test("what's on: the newest started entry; idle means nothing", () => {
  const records = recs(entry("e1", C, la(9)), entry("e2", W, la(10, 30)), entry("e3", L, la(13)));
  const on = nowOn(records, la(11));
  assert.equal(on?.block.title, "Walk");
  assert.equal(on?.block.start, la(10, 30));
  assert.equal(on?.block.status, "running");
  assert.equal(nowOn(recs(entry("e1", C, la(9)), entry("e2", "idle", la(10))), la(11)), null);
  assert.equal(nowOn(recs(), la(11)), null);
});

test("deleted entries don't count", () => {
  const records = recs(entry("e1", C, la(9)), entry("e2", W, la(10)), { k: "entry", id: "e2", v: 99999, dev: "ph-aaaaaa", del: true });
  assert.equal(nowOn(records, la(11))?.block.title, "Code");
});

test("today's time starts at 4am: an entry across 4am counts only its part after", () => {
  const records = recs(
    entry("e0", R, la(2, 0)), // reading from 2am (yesterday's diary day) to 5am
    entry("e1", C, la(5)), // code 5:00–7:00
    entry("e2", "idle", la(7)),
    entry("e3", W, la(8)), // walk 8:00 – now (9:00)
  );
  const t = today(records, la(9), LA);
  assert.equal(t.from, la(4));
  assert.equal(total(t, "Ungrouped"), 1 * HOUR);
  assert.equal(total(t, "Work"), 2 * HOUR);
  assert.equal(total(t, "Body"), 1 * HOUR);
  assert.equal(t.logged, 4 * HOUR);
  assert.equal(t.groups[0].group, "Work"); // largest first
});

test("before 4am, today is still yesterday's diary day", () => {
  const records = recs(entry("e1", C, la(20, 0, 9)), entry("e2", W, la(1, 0, 10)));
  const t = today(records, la(3, 0, 10), LA);
  assert.equal(t.from, la(4, 0, 9));
  assert.equal(total(t, "Work"), 5 * HOUR);
  assert.equal(total(t, "Body"), 2 * HOUR);
});

test("the same log gives different totals in another time zone", () => {
  // 11am in LA is 3am the next day in Tokyo: Tokyo's diary day began at 4am Tokyo = 12pm LA the day before
  const records = recs(entry("e1", C, la(9, 0, 9)), entry("e2", W, la(13, 0, 9)), entry("e3", L, la(10, 0, 10)));
  const now = la(11, 0, 10);
  const inLA = today(records, now, LA);
  const inTokyo = today(records, now, TOKYO);
  assert.equal(total(inLA, "Body"), 6 * HOUR); // walk from 4am LA to 10am
  assert.equal(total(inLA, "Work"), 0);
  assert.equal(total(inTokyo, "Work"), 1 * HOUR); // 12pm–1pm LA the day before
  assert.equal(total(inTokyo, "Body"), 21 * HOUR); // 1pm to 10am
});

test("an entry with extras counts once for every group among its activities", () => {
  const records = recs(entry("e1", L, la(12), { extras: [C, W, "ph-aaaaaa:a:404"] }), entry("e2", "idle", la(13)));
  const g = groupTotals(records, la(4), la(14));
  assert.deepEqual(g.map((x) => [x.group, x.ms]).sort(), [["Body", HOUR], ["Life", HOUR], ["Ungrouped", HOUR], ["Work", HOUR]].sort());
});

test("entries in the future don't count", () => {
  const records = recs(entry("e1", C, la(9)), entry("e2", W, la(15)));
  const t = today(records, la(10), LA);
  assert.equal(t.logged, HOUR);
  assert.equal(nowOn(records, la(10))?.block.title, "Code");
});

test("recent: newest first, as blocks, a step entry named after its step", () => {
  const records = recs(
    { k: "plan", id: "backplan:p:p1", v: 5, dev: "bp-1", name: "Outing", tz: LA, deadline: la(15), state: "active", steps: [{ key: "pack", title: "Pack the bag", start: la(9), end: la(9, 30), kind: "task", who: ["me"] }] },
    entry("e1", C, la(8)), entry("e2", L, la(9), { plan: "p1/pack" }), entry("e3", R, la(9, 40), { title: "Short story" }),
  );
  const r = recent(records, la(10), 5);
  assert.deepEqual(r.map((b) => b.title), ["Short story", "Pack the bag", "Code"]);
  assert.deepEqual(r.map((b) => b.status), ["running", "done", "done"]);
  assert.equal(r[1].end - r[1].start, 40 * MIN);
  for (const b of r) for (const k of ["id", "start", "end", "title", "kind", "status"]) assert.ok(k in b);
});

test("blocks carry the activity's colour as CSS", () => {
  const b = entryBlocks(recs(entry("e1", C, la(8))), la(9))[0];
  assert.equal(b.color, "#0000ff");
  assert.equal(b.kind, "Work");
});
