import assert from "node:assert/strict";
import { test } from "node:test";
import { faces } from "../src/calendar/dash/story-view.ts";
import { shelvesHTML } from "../src/calendar/dash/shelf-view.ts";
import { openedHTML } from "../src/calendar/dash/shot-view.ts";
import { prune } from "../src/hub/records.ts";
import { photoOf, shots, takeOff } from "../src/logic/photos.ts";
import { person, story } from "../src/logic/story.ts";
import { act, entry, la, recs } from "./fixtures.ts";

const face = (id: string, c: object, more = {}) => ({ k: "doc", id: `jonodash:doc:faces/${id}`, v: 1, dev: "ph", c, ...more });
const link = (id: string, title: string, emoji = "") => ({ k: "link", id, v: 1, dev: "ph", title, kind: "person", emoji });

test("a person's picture is found by name, however it's written", () => {
  const r = recs(face("1", { n: "Ana Pretend", m: "webp", p: "UklGRg==" }));
  assert.equal(photoOf(r, " ana pretend"), "data:image/webp;base64,UklGRg==");
  assert.equal(photoOf(r, "Ana"), undefined);
});

test("only real pictures are drawn, and a deleted one is gone", () => {
  const r = recs(face("1", { n: "A", m: "svg+xml", p: "UklG" }), face("2", { n: "B", m: "png", p: '"><img src=x>' }), face("3", { n: "C", m: "png", p: "UklG" }, { del: true }));
  assert.deepEqual(["A", "B", "C"].map((n) => photoOf(r, n)), [undefined, undefined, undefined]);
});

test("the day's people have their pictures; the others keep their emoji or initials", () => {
  const r = recs(link("ana", "Ana Pretend", "🌵"), link("bo", "Bo", "🐢"), link("cy", "Cy Madeup"), act("w", "Walk", "Body"), face("1", { n: "Ana Pretend", m: "webp", p: "UklG" }), entry("e", "w", la(9), { links: ["ana", "bo", "cy"] }));
  const people = story(r, la(4), la(4, 0, 11), la(13))[0].people;
  assert.deepEqual(people.map((p) => !!p.photo), [true, false, false]);
  const html = faces(people);
  assert.match(html, /class="pic" title="Ana Pretend"><img src="data:image\/webp;base64,UklG" alt="">/);
  assert.match(html, /🐢.*CM/);
  assert.equal(person(r, r.bo as never).photo, undefined);
});

const pic = (id: string, ts: number, more: object = {}) => ({ k: "doc", id: `jonodash:doc:photos/${id}`, v: 1, dev: "ph", c: { ts, w: 480, h: 360, m: "webp", p: "UklG", ...more } });
const full = (id: string, ts: number, f: string) => ({ k: "doc", id: `jonodash:doc:photos/${id}/full`, v: 1, dev: "ph", c: { ts, f } });
const DAY: [number, number] = [la(4), la(4, 0, 11)];

test("a photo stands on the shelf of what was on when it was taken", () => {
  const r = recs(act("w", "Walk", "Body"), act("c", "Code", "Work"), entry("e1", "w", la(9)), entry("e2", "c", la(10)), pic("b", la(9, 40)), pic("a", la(9, 10)), pic("run", la(12)), pic("other-day", la(9, 0, 12)));
  const rows = story(r, ...DAY, la(12, 30));
  assert.deepEqual(rows.map((x) => x.photos.map((p) => p.id)), [["a", "b"], ["run"]]);
});

test("one from before anything was logged stands by itself, and keeps a short quiet stretch", () => {
  const rows = story(recs(act("w", "Walk", "Body"), entry("e1", "w", la(9)), entry("i", "idle", la(10)), entry("e2", "w", la(10, 5)), pic("early", la(7)), pic("gap", la(10, 2))), ...DAY, la(12));
  assert.deepEqual(rows.map((x) => [x.kind, x.photos.length]), [["alone", 1], ["did", 0], ["quiet", 1], ["did", 0]]);
  assert.equal(shelvesHTML(rows, "UTC").match(/class="print"/g)?.length, 2);
});

test("only sound photos and Drive files get through", () => {
  const r = recs(pic("ok", la(9), { t: '"><b>hi' }), full("ok", la(9), "1aB_c-d2e3f4g5"), pic("bad", la(9), { p: "<svg>" }), pic("odd", la(9), { m: "svg+xml" }), pic("link", la(9)), full("link", la(9), "x/../../evil?y=1"));
  const got = shots(r);
  assert.deepEqual(got.map((s) => [s.id, s.full]), [["link", null], ["ok", "https://drive.google.com/file/d/1aB_c-d2e3f4g5/view"]]);
  assert.ok(!openedHTML(got[1], "UTC").includes("<b>"));
});

test("taken off, both its records go; old ones leave this browser", () => {
  const r = recs(pic("a", la(9)), full("a", la(9), "1aB_c-d2e3f4g5"), pic("b", la(9)));
  assert.deepEqual(takeOff(r, "a").map((x) => x.id), ["jonodash:doc:photos/a", "jonodash:doc:photos/a/full"]);
  assert.equal(takeOff(r, "b").length, 1);
  assert.equal(shots(prune(r, la(9, 0, 17))).length, 2);
  assert.deepEqual(Object.keys(prune(r, la(9, 0, 19))).filter((x) => x.startsWith("jonodash:")), []);
});
