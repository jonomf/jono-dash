// Flick on the web: strokes, what the zones show, the typed lists, and what the boxes write. Invented data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { merge, type EntryRec, type MomentRec } from "../src/hub/records.ts";
import { momUrlProblem, MomSheet } from "../src/hub/mom.ts";
import {
  appsWheel, askWhich, badLines, dayArcs, editEntry, eventRec, fitDay, habitDoc, habits, mediaWheel, momDone, momSend, momSetup, momWheel, nowSays, nowWheel, parseLines, scene, tileAt, titlesOf, undo, zoneAt,
  type MomStatus, type Stretch,
} from "../src/logic/flick.ts";
import { docId, readThings, thingRecords } from "../src/logic/docs.ts";
import { answer } from "../src/logic/doing.ts";
import { placeGlyph, placeShort } from "../src/logic/places.ts";
import { Stroke, type Items, type P } from "../src/logic/stroke.ts";
import { act, entry, la, LA, recs } from "./fixtures.ts";

// ---------------------------------------------------------------- strokes
const leaf = (label: string) => ({ label, glyph: label, do: label });
const none = null;
const RING: Items<string> = [
  { label: "Up", glyph: "U", folder: [leaf("up-up"), none, leaf("up-right"), none, none, none, none, none] },
  none, leaf("right"), none, none, none, none, none,
];
function stroke(points: P[], step = 10, root = RING) {
  let t = 0;
  const s = new Stroke(root, points[0], t);
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1], b = points[k], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6);
    for (let i = 1; i <= n; i++) s.move({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }, (t += step));
  }
  return { s, end: (wait = 0) => { if (wait) s.tick(t + wait); return s.up(points.at(-1)!, t + wait); } };
}
const O = { x: 200, y: 200 };

test("a straight flick picks, and goes straight on through a folder", () => {
  const right = stroke([O, { x: 280, y: 205 }]).end();
  assert.equal(right.kind === "pick" && right.item.do, "right");
  const up = stroke([O, { x: 200, y: 120 }]).end();
  assert.equal(up.kind === "pick" && up.item.do, "up-up");
  assert.deepEqual(up.kind === "pick" && up.path, [0, 0]);
});
test("a sharp turn goes into the folder", () => {
  const r = stroke([O, { x: 200, y: 130 }, { x: 270, y: 130 }]).end();
  assert.equal(r.kind === "pick" && r.item.do, "up-right");
});
test("after an item that isn't a folder there's nothing to turn into: where the stroke ends counts", () => {
  assert.equal(stroke([O, { x: 270, y: 200 }, { x: 270, y: 180 }]).end().kind, "pick");
  assert.equal(stroke([O, { x: 270, y: 200 }, { x: 270, y: 60 }]).end().kind, "none");
});
test("holding still: turns no longer count, and a folder held on opens", () => {
  const h = stroke([O, { x: 200, y: 130 }]);
  const r = h.end(500);
  assert.deepEqual(r, { kind: "open", path: [0] });
});
test("no movement is a tap; an empty direction is nothing", () => {
  assert.equal(stroke([O, { x: 203, y: 202 }]).end().kind, "tap");
  assert.equal(stroke([O, { x: 200, y: 290 }]).end().kind, "none");
});

// ---------------------------------------------------------------- zones and wheels
test("zones and tiles are where the phone has them", () => {
  assert.deepEqual([zoneAt(0.1, 0.1), zoneAt(0.9, 0.1), zoneAt(0.1, 0.9), zoneAt(0.9, 0.9), zoneAt(0.5, 0.4)], ["media", "feel", "mom", "now", "apps"]);
  assert.equal(tileAt(0.1, 0.35)?.type, "music");
  assert.equal(tileAt(0.1, 0.1)?.type, "podcasts");
  assert.equal(tileAt(0.35, 0.1)?.type, "books");
  assert.equal(tileAt(0.45, 0.45), null);
  const w = mediaWheel();
  assert.deepEqual([w[6]?.label, w[7]?.label, w[0]?.label], ["Music", "Podcasts", "Audiobooks"]);
  assert.equal(w[6]?.folder?.[6]?.label, "YouTube Music");
});
test("Now's wheel has the events only where a direction is free", () => {
  assert.equal(nowWheel(recs(), la(12))[5]?.label, "Something happened");
  const five = recs(act("ph-aaaaaa:a:5", "Rest", "Rest"), act("ph-aaaaaa:a:6", "Play", "Play"));
  assert.notEqual(nowWheel(five, la(12))[5]?.label, "Something happened");
});
test("apps are read from lines, clockwise from up", () => {
  const text = "AI: 🤖 One https://one.example/\n-\nMail https://mail.example/a:b\nAI: Two https://two.example/\nnonsense";
  const w = appsWheel(text);
  assert.equal(w[0]?.label, "AI");
  assert.deepEqual([w[0]?.folder?.[0]?.label, w[0]?.folder?.[6]?.label], ["One", "Two"]);
  assert.equal(w[1], null);
  assert.deepEqual(w[2]?.do, { do: "open", url: "https://mail.example/a:b" });
  assert.deepEqual(badLines(text), ["nonsense"]);
  assert.equal(parseLines("🇪🇸 Spanish https://x.example")[0]?.glyph, "🇪🇸");
  assert.deepEqual(badLines("Bad javascript:alert(1)"), ["Bad javascript:alert(1)"]);
});
test("a habit's tick counts until 4am", () => {
  const r = merge(recs(), [{ ...habitDoc("boreen", true, la(23), LA), v: 1, dev: "x" }]);
  const done = (t: number) => habits(r, t, LA).find((h) => h.key === "boreen")?.done;
  assert.equal(done(la(23, 30)), true);
  assert.equal(done(la(3, 59, 11)), true);
  assert.equal(done(la(4, 0, 11)), false);
});

// ---------------------------------------------------------------- Mom's ring, from a file
const FILE = JSON.stringify({ kind: "jono-things", at: "2026-06-01T00:00:00Z", docs: { flick: { mom: { title: "Mom", line: "how", pill: "call", ring: [
  { at: 0, label: "Asleep", glyph: "a", field: "sleep", alt: { label: "Awake", glyph: "b" } },
  { at: 7, label: "More", glyph: "m", ring: [{ label: "Called", glyph: "c", field: "call", toggle: true }, { at: 3, label: "Weigh", glyph: "w", field: "kg", ask: "number" }] },
] } } } });
const status = (o: Partial<MomStatus> = {}): MomStatus => ({ at: la(10), day: "2026-6-10", sleep: { state: "asleep", since: la(9) }, today: { call: "TRUE", how: "Fine (really)" }, sheetUrl: "", ...o });
test("her ring comes from the file, with today's words", () => {
  const r = merge({}, thingRecords(readThings(FILE), {}).map((x) => ({ ...x, v: 1, dev: "x" })));
  const setup = momSetup(r)!;
  const w = momWheel(setup, status(), la(12), LA);
  assert.equal(w[0]?.label, "Awake");
  assert.equal(w[7]?.folder?.[7]?.label, "Called");
  assert.equal(w[7]?.folder?.[3]?.label, "Weigh", "in its own direction");
  assert.equal(momDone(status(), "call", la(12), LA), true);
  assert.equal(momDone(status(), "call", la(5, 0, 11), LA), false, "not the next day");
  const called = setup.ring[1].ring!;
  assert.deepEqual(momSend(called[0], status(), la(12), LA), { field: "call", value: "false" });
  assert.equal(momSend(called[1], status(), la(12), LA), null, "asked first");
  assert.deepEqual(momSend(setup.ring[0], status(), la(12), LA), { field: "sleep" });
});
test("her sheet: the key goes in the form, never in the address asked", async () => {
  assert.equal(momUrlProblem("https://script.google.com/macros/s/x/exec?key=abc"), "");
  assert.notEqual(momUrlProblem("https://script.google.com/macros/s/x/exec"), "");
  assert.notEqual(momUrlProblem("https://evil.example/macros/s/x/exec?key=abc"), "");
  const kept = new Map<string, string>(), asked: [string, string][] = [];
  const m = new MomSheet({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) }, async (url, i) => { asked.push([url, String(i.body)]); return { text: async () => '{"sleep":{"state":"awake"},"today":{},"sheetUrl":"https://docs.google.com/x"}' }; });
  m.connect("https://script.google.com/macros/s/x/exec?key=abc");
  assert.equal(await m.refresh(), true);
  assert.equal(asked[0][0], "https://script.google.com/macros/s/x/exec");
  assert.equal(new URLSearchParams(asked[0][1]).get("key"), "abc");
  assert.equal(m.status()?.sleep.state, "awake");
});

// ---------------------------------------------------------------- the scene
const link = (id: string, title: string, kind: string) => ({ k: "link", id, v: 1, dev: "ph-aaaaaa", title, kind, emoji: "", archived: false });
const LINKS = [link("l:1", "Ana", "person"), link("l:2", "Bo's House", "place"), link("l:3", "Trip", "context"), link("l:4", "Old Note", "other")];
test("who, where and the last place said", () => {
  const r = recs(...LINKS, entry("e1", "ph-aaaaaa:a:2", la(9), { links: ["l:1", "l:2"] }), entry("e2", "ph-aaaaaa:a:1", la(10), { extras: ["ph-aaaaaa:a:3"] }));
  const s = scene(r, la(11, 30), LA);
  assert.deepEqual(s.on?.acts.map((a) => a.name), ["Code", "Lunch"]);
  assert.equal(s.on?.place, null);
  assert.equal(s.lastPlace?.name, "Bo's House");
  assert.deepEqual(nowSays(s, la(11, 30)), ["Code + Lunch", "1h 30m"]);
  assert.equal(s.day.length, 2);
  assert.equal(placeGlyph("Bo's House"), "🏡");
  assert.equal(placeShort("Bo's House"), "Bo's");
  assert.equal(placeGlyph("Pretend Coffee Shop"), "☕");
});
const str = (h: number, mins: number, name: string, more: Partial<Stretch> = {}): Stretch => ({ at: la(h), to: la(h, mins), acts: [{ name, emoji: "" }], with: [], feel: "", event: false, note: false, ...more });
test("a full day keeps the longest, and always what's going on", () => {
  const day = [...Array.from({ length: 20 }, (_, i) => str(4 + (i >> 1), i % 2 ? 50 : 20, `a${i}`)), str(20, 0, "now", { to: null })];
  const got = fitDay(day, 5, la(20, 1));
  assert.equal(got.length, 5);
  assert.equal(got.at(-1)?.acts[0].name, "now");
  for (const a of dayArcs(day, la(20, 1))) for (const p of a.items) assert.ok(p.x > 0.5 && p.x < 1 && p.y > 0 && p.y < 0.5, "in the top right");
});

// ---------------------------------------------------------------- what's written
let k = 0;
const ids = { entry: () => `jd-aaaaaa:e:${++k}`, moment: () => `jd-aaaaaa:n:${++k}` };
test("editing what's on keeps the rest of it", () => {
  const r = recs(...LINKS, entry("e1", "ph-aaaaaa:a:1", la(9), { links: ["l:1", "l:4"], ctx: "l:3", plan: "p/s", title: "Lunch step" }));
  const out = editEntry(r, "e1", { people: [], place: "l:2", extras: ["ph-aaaaaa:a:2", "ph-aaaaaa:a:1"], title: " Own words " })!;
  assert.deepEqual({ ...out }, { k: "entry", id: "e1", act: "ph-aaaaaa:a:1", start: la(9), links: ["l:2", "l:4"], ctx: "l:3", title: "Lunch step", extras: ["ph-aaaaaa:a:2"], plan: "p/s" });
});
test("which one it is: asked by the activity, with the titles used before", () => {
  assert.deepEqual([askWhich("Video games"), askWhich("Watch TV"), askWhich("Reading"), askWhich("Code")], ["Which game?", "Watching what?", "Reading what?", "Which one?"]);
  const r = recs(entry("e1", "ph-aaaaaa:a:1", la(8), { title: "One" }), entry("e2", "ph-aaaaaa:a:1", la(9), { title: "Two" }), entry("e3", "ph-aaaaaa:a:1", la(10), { title: "one" }), entry("e4", "ph-aaaaaa:a:1", la(11)));
  assert.deepEqual(titlesOf(r, "ph-aaaaaa:a:1"), ["one", "Two"]);
  assert.equal(editEntry(r, "e4", { people: [], place: null, extras: [], title: " Three " })!.title, "Three");
});
test("an event is a moment, and nothing on it changes", () => {
  const r = recs(...LINKS, entry("e1", "ph-aaaaaa:a:1", la(9)));
  assert.equal(eventRec(r, { act: null, people: [], text: "  " }, la(10), ids), null);
  const e = eventRec(r, { act: "ph-aaaaaa:a:2", people: ["l:1"], text: "hi" }, la(10), ids)!;
  assert.deepEqual([e.k, e.kind, e.entry, e.refs], ["moment", "event", "e1", [["activity", "ph-aaaaaa:a:2"], ["link", "l:1"]]]);
  assert.equal((Object.values(merge(r, [{ ...e, v: 2, dev: "x" }])).filter((x) => x.k === "moment")[0] as MomentRec).refs.length, 2);
});
test("undo brings back what was on", () => {
  const r = recs(entry("e1", "ph-aaaaaa:a:1", la(9)));
  const out = answer(r, { pick: "ACT", act: "ph-aaaaaa:a:2" }, la(10), ids).out;
  const after = merge(r, out.map((x) => ({ ...x, v: 9e12, dev: "jd-aaaaaa" })));
  assert.equal(scene(after, la(11), LA).on?.acts[0].name, "Walk");
  const back = merge(after, undo(r, out).map((x) => ({ ...x, v: 9e12 + 1, dev: "jd-aaaaaa" })));
  assert.equal(scene(back, la(11), LA).on?.acts[0].name, "Code");
  const e = editEntry(r, "e1", { people: [], place: null, extras: [], title: "x" })!;
  const [was] = undo(r, [e]);
  assert.equal((was as unknown as EntryRec).title, null);
  assert.ok(!("v" in was));
});
test("the documents have ids of their own", () => assert.equal(docId("flick", "mom"), "jonodash:doc:flick/mom"));
