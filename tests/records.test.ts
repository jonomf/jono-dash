import assert from "node:assert/strict";
import { test } from "node:test";
import { applyReply, emptyState, keep, KEEP_ENTRIES, merge, newer, nextRequest, prune, urlProblem, type EntryRec, type Rec } from "../src/hub/records.ts";
import { entry, la } from "./fixtures.ts";

const r = (id: string, v: number, dev = "ph-a", extra = {}) => ({ k: "entry", id, v, dev, act: "x", start: 1, ...extra });

test("newer: higher v wins, ties go to the higher dev", () => {
  assert.equal(newer(r("a", 2) as Rec, r("a", 1) as Rec), true);
  assert.equal(newer(r("a", 1) as Rec, r("a", 2) as Rec), false);
  assert.equal(newer(r("a", 1, "pc-b") as Rec, r("a", 1, "ph-a") as Rec), false);
  assert.equal(newer(r("a", 1, "ph-b") as Rec, r("a", 1, "ph-a") as Rec), true);
  assert.equal(newer(r("a", 1) as Rec, undefined), true);
});

test("merge: same result whatever order versions arrive in", () => {
  const versions = [r("e1", 3, "ph-a", { act: "three" }), r("e1", 1, "ph-a", { act: "one" }), r("e1", 2, "pc-b", { act: "two" })];
  const a = merge({}, versions);
  const b = merge({}, [...versions].reverse());
  assert.deepEqual(a, b);
  assert.equal((a.e1 as EntryRec).act, "three");
});

test("merge: skips kinds it doesn't use and malformed rows, keeps the seq out", () => {
  const out = merge({}, [
    { k: "moment", id: "m1", v: 1, dev: "x", text: "no time" },
    { k: "day", id: "d1", v: 1, dev: "x", text: "note" },
    { k: "entry", id: "bad", v: "nope" },
    null, "string",
    { ...r("e1", 1), seq: 44, links: ["ph-a:l:1"] },
  ]);
  assert.deepEqual(Object.keys(out), ["e1"]);
  assert.equal("seq" in out.e1, false);
  assert.deepEqual((out.e1 as EntryRec).links, ["ph-a:l:1"]);
});

test("a deleted entry keeps its start; a deletion of one never seen is dropped", () => {
  let recs = merge({}, [r("e1", 1, "ph-a", { start: 500 })]);
  recs = merge(recs, [{ k: "entry", id: "e1", v: 2, dev: "ph-a", del: true }, { k: "entry", id: "e9", v: 2, dev: "ph-a", del: true }]);
  assert.deepEqual(recs.e1, { k: "entry", id: "e1", v: 2, dev: "ph-a", del: true, start: 500 });
  assert.equal(recs.e9, undefined);
});

test("plan and step records are kept with their fields", () => {
  const p = keep({ k: "plan", id: "backplan:p:x", v: 1, dev: "bp-1", name: "Trip", tz: "UTC", deadline: 9, state: "active", steps: [{ key: "a", title: "Pack", start: 1, end: 2, kind: "task", who: ["me"] }, { key: "broken" }] }, {});
  assert.equal((p as any).steps.length, 1);
  const s = keep({ k: "step", id: "backplan:s:x/a", v: 1, dev: "bp-1", plan: "x", step: "a", status: "weird", started: null, ended: null, entry: null }, {});
  assert.equal((s as any).status, "todo");
});

test("applyReply stores the cursor with its epoch; an epoch change restarts cleanly", () => {
  let st = applyReply(emptyState(), { ok: true, seq: 120, epoch: 1, changes: [r("e1", 1)] });
  assert.equal(st.since, 120);
  assert.equal(st.epoch, 1);
  // after a compaction the hub answers from the start with its new epoch: reading again changes nothing
  st = applyReply(st, { ok: true, seq: 30, epoch: 2, changes: [r("e1", 1)] });
  assert.equal(st.since, 30);
  assert.equal(st.epoch, 2);
  assert.equal(Object.keys(st.records).length, 1);
});

test("nextRequest never pushes", () => {
  const req = nextRequest({ since: 5, epoch: 2, records: {}, reads: 2 }, "k", "jd-000000");
  assert.deepEqual(req, { key: "k", dev: "jd-000000", push: [], since: 5, limit: 500, epoch: 2 });
});

test("prune keeps recent entries and the newest few, drops old ones", () => {
  const now = la(12);
  const old = Array.from({ length: 20 }, (_, i) => entry(`old${i}`, "x", now - 10 * 86_400_000 + i * 60_000));
  const fresh = entry("fresh", "x", now - 3_600_000);
  const recs = prune(merge({}, [...old, fresh]), now);
  const ids = Object.keys(recs);
  assert.equal(ids.length, KEEP_ENTRIES);
  assert.ok(ids.includes("fresh"));
  assert.ok(ids.includes("old19") && !ids.includes("old0"));
});

test("moments: the last week's are kept, a deleted one goes, and an event keeps who and what", () => {
  const now = la(12);
  const m = (id: string, ts: number, extra = {}) => ({ k: "moment", id, v: 1, dev: "ph", ts, kind: "note", title: "", text: "Made up", mood: null, entry: null, tags: [], refs: [], ...extra });
  let recs = merge({}, [m("new", now - 3_600_000), m("old", now - 9 * 86_400_000), m("ev", now, { kind: "event", refs: [["activity", "a1"], ["link", "l1"], "bad"] })]);
  assert.deepEqual((recs.ev as any).refs, [["activity", "a1"], ["link", "l1"]]);
  recs = merge(recs, [{ k: "moment", id: "new", v: 2, dev: "ph", del: true }, { k: "moment", id: "never", v: 2, dev: "ph", del: true }]);
  assert.equal(recs.new.del, true);
  assert.deepEqual(Object.keys(prune(recs, now)).sort(), ["ev", "new"]);
});

test("prune drops plans long past and keeps definitions", () => {
  const now = la(12);
  const recs = merge({}, [
    { k: "plan", id: "backplan:p:old", v: 1, dev: "bp", name: "Old", tz: "UTC", deadline: now - 90 * 86_400_000, state: "closed", steps: [] },
    { k: "plan", id: "backplan:p:new", v: 1, dev: "bp", name: "New", tz: "UTC", deadline: now + 86_400_000, state: "active", steps: [] },
    { k: "act", id: "a1", v: 1, dev: "ph", name: "Old act" },
  ]);
  assert.deepEqual(Object.keys(prune(recs, now)).sort(), ["a1", "backplan:p:new"]);
});

test("the key only goes to an Apps Script /exec URL over https", () => {
  assert.equal(urlProblem("https://script.google.com/macros/s/abc/exec"), "");
  assert.notEqual(urlProblem("http://script.google.com/macros/s/abc/exec"), "");
  assert.notEqual(urlProblem("https://example.com/exec"), "");
  assert.notEqual(urlProblem("https://script.google.com/macros/s/abc/dev"), "");
  assert.notEqual(urlProblem("not a url"), "");
});

test("prune keeps a kept plan's progress whatever its version, and drops a dropped plan's", () => {
  const now = la(12);
  const recs = merge({}, [
    { k: "plan", id: "backplan:p:new", v: 1, dev: "bp", name: "New", tz: "UTC", deadline: now + 86_400_000, state: "active", steps: [] },
    { k: "plan", id: "backplan:p:old", v: 1, dev: "bp", name: "Old", tz: "UTC", deadline: now - 90 * 86_400_000, state: "closed", steps: [] },
    { k: "step", id: "backplan:s:new/a", v: 2, dev: "bp", plan: "new", step: "a", status: "done" },
    { k: "step", id: "backplan:s:old/a", v: now, dev: "bp", plan: "old", step: "a", status: "done" },
    { k: "step", id: "backplan:s:unseen/a", v: now - 1000, dev: "bp", plan: "unseen", step: "a", status: "done" },
  ]);
  assert.deepEqual(Object.keys(prune(recs, now)).sort(), ["backplan:p:new", "backplan:s:new/a", "backplan:s:unseen/a"]);
});
