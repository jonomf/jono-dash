import assert from "node:assert/strict";
import { test } from "node:test";
import { faces } from "../src/calendar/dash/story-view.ts";
import { photoOf } from "../src/logic/photos.ts";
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
