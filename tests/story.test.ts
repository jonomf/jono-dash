import assert from "node:assert/strict";
import { test } from "node:test";
import { FULL_MS, lit, shelvesHTML } from "../src/calendar/dash/shelf-view.ts";
import { storyHTML } from "../src/calendar/dash/story-view.ts";
import { hue, initials, story } from "../src/logic/story.ts";
import { act, entry, la, recs } from "./fixtures.ts";

const link = (id: string, title: string, kind: string, emoji = "") => ({ k: "link", id, v: 1, dev: "ph", title, kind, emoji });
const moment = (id: string, ts: number, extra = {}) => ({ k: "moment", id, v: 1, dev: "ph", ts, kind: "note", title: "", text: "", mood: null, entry: null, tags: [], refs: [], ...extra });
const DAY: [number, number] = [la(4), la(4, 0, 11)];
const base = [
  link("ana", "Ana Pretend", "person"), link("home", "Home", "place", "🏠"), act("ph1", "Phone", "", { emoji: "📱" }),
  { k: "mood", id: "good", v: 1, dev: "ph", name: "good", level: 2, emoji: "" }, { k: "tag", id: "calm", v: 1, dev: "ph", name: "calm", emoji: "🌊" },
  entry("e0", "ph-aaaaaa:a:4", la(1)), entry("e1", "ph-aaaaaa:a:1", la(9), { links: ["home", "ana"], extras: ["ph-aaaaaa:a:2"] }),
  entry("e2", "idle", la(11)), entry("e3", "ph-aaaaaa:a:3", la(12)),
];

test("what, who and where; clipped to the day; the last one is still running", () => {
  const rows = story(recs(...base), ...DAY, la(13));
  assert.deepEqual(rows.map((r) => [r.id, r.kind, r.running]), [["e0", "did", false], ["e1", "did", false], ["e2", "quiet", false], ["e3", "did", true]]);
  assert.equal(rows[0].start, la(4));
  assert.deepEqual(rows[1].acts.map((a) => a.name), ["Code", "Walk"]);
  assert.deepEqual(rows[1].people.map((p) => p.name), ["Ana Pretend"]);
  assert.equal(rows[1].place?.name, "Home");
});

test("an earlier day ends with the day and nothing in it is running", () => {
  const rows = story(recs(...base), ...DAY, la(13, 0, 12));
  assert.deepEqual([rows.at(-1)!.end, rows.at(-1)!.running], [DAY[1], false]);
});

test("moments go with their entry, else what was on, else stand alone", () => {
  const rows = story(recs(...base,
    moment("m1", la(12, 30), { entry: "e1", text: "about the code" }),
    moment("m2", la(9, 30), { mood: "good", tags: ["calm"], kind: "feeling" }),
  ), ...DAY, la(13));
  assert.deepEqual(rows[1].marks.map((m) => m.id), ["m2", "m1"]);
  assert.deepEqual([rows[1].marks[0].emoji, rows[1].marks[0].words, rows[1].marks[0].feeling], ["🙂", "good, 🌊 calm", true]);
  const only = story(recs(moment("m3", la(8), { text: "early" })), ...DAY, la(13));
  assert.equal(only[0].kind, "alone");
});

test("an event shows its activity and person, and changes nothing that was on", () => {
  const rows = story(recs(...base, moment("ev", la(12, 10), { kind: "event", text: "Asked about the tickets", refs: [["activity", "ph1"], ["link", "ana"]] })), ...DAY, la(13));
  assert.equal(rows.length, 4);
  const m = rows[3].marks[0];
  assert.deepEqual([m.event, m.emoji, m.words, m.people[0].name, m.note], [true, "📱", "Phone · Ana Pretend", "Ana Pretend", "Asked about the tickets"]);
});

test("a people garden contact reads like an event", () => {
  const rows = story(recs(...base, { k: "tracker", id: "tk", v: 1, dev: "ph", name: "In touch", emoji: "🌱", kind: "pick", preset: "contact" },
    moment("c", la(12, 20), { kind: "tracker", tracker: "tk", value: "💬 Texted", refs: [["link", "ana"]] })), ...DAY, la(13));
  const m = rows[3].marks[0];
  assert.deepEqual([m.event, m.emoji, m.words], [true, "💬", "Texted · Ana Pretend"]);
});

test("text from the log is escaped, and a note opens", () => {
  const r = recs(...base, moment("m1", la(9, 5), { text: "<img src=x>" }));
  const rows = story(r, ...DAY, la(13));
  assert.ok(!storyHTML(rows, "UTC").includes("<img"));
  assert.ok(storyHTML(rows, "UTC", new Set(["m1"])).includes('aria-expanded="true"'));
});

test("initials and colours are steady", () => {
  assert.equal(initials("ana pretend"), "AP");
  assert.equal(hue("Ana"), hue(" ana "));
});

test("a game or a movie by name says which activity it was, too", () => {
  const rows = story(recs(...base.slice(0, 5), entry("e1", "ph-aaaaaa:a:1", la(9), { title: "Star Quest" }), entry("e2", "idle", la(11))), ...DAY, la(13));
  assert.equal(rows[0].name, "Star Quest");
  assert.match(storyHTML(rows, "America/Los_Angeles"), /<b>Star Quest<\/b><span>Code · /);
  // called by its activity, it isn't said twice
  const plain = story(recs(...base.slice(0, 5), entry("e1", "ph-aaaaaa:a:1", la(9))), ...DAY, la(13));
  assert.doesNotMatch(storyHTML(plain, "America/Los_Angeles"), /<span>Code · /);
});

test("shelves: one per activity, with who, where and what happened on it", () => {
  const rows = story(recs(...base,
    moment("m2", la(9, 30), { mood: "good", kind: "feeling" }),
    moment("ev", la(9, 40), { kind: "event", refs: [["activity", "ph1"], ["link", "ana"]] })), ...DAY, la(13));
  const html = shelvesHTML(rows, "America/Los_Angeles");
  assert.equal(html.match(/class="shelf(?: running)?"/g)?.length, 3);
  assert.equal(html.match(/class="shelf bare"/g)?.length, 1); // the quiet stretch
  assert.match(html, /<b>Code \+ Walk<\/b>.*🏠<\/i>Home/);
  assert.match(html, /<b>🙂<\/b>/);
  assert.match(html, /class="bit"[^>]*>📱/);
  assert.match(html, /shelf running/);
});

test("shelves: the lit part grows to three hours, and never disappears", () => {
  assert.deepEqual([0, 90 * 60_000, FULL_MS, 9 * FULL_MS].map(lit), [8, 50, 100, 100]);
});

test("shelves: log text is escaped, an empty day says so, and the next step has a bare board", () => {
  const rows = story(recs(...base, moment("m1", la(9, 5), { text: "<img src=x>" })), ...DAY, la(13));
  assert.ok(!shelvesHTML(rows, "UTC").includes("<img"));
  assert.match(shelvesHTML([], "UTC"), /Nothing on the shelves/);
  const up = { ref: "p/s", plan: "p", key: "s", title: "Pack <b>", line: "at 10pm", phase: "NEXT", tap: "DO" } as const;
  assert.match(shelvesHTML(rows, "UTC", new Set(), up), /▸ Pack &lt;b&gt; · at 10pm/);
  assert.doesNotMatch(shelvesHTML(rows, "UTC", new Set(), { ...up, phase: "DOING" }), /▸/);
});
