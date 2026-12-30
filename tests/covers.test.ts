import assert from "node:assert/strict";
import { test } from "node:test";
import { shelvesHTML } from "../src/calendar/dash/shelf-view.ts";
import { bookUrl, coverOf, kindOf, posterUrl, readTitle, type Shelf } from "../src/logic/covers.ts";
import type { Row } from "../src/logic/story.ts";

const DAY = "2026-06-10";
const shelf: Shelf = {
  movies: [
    { t: "The Paper Moonship", y: 1999, f: { p: "123/paper-moonship" } }, { t: "Twice Told", y: 1970, f: { p: "1/a" } },
    { t: "Twice Told", y: 2020, on: DAY, f: { p: "2/b" } }, { t: "No Picture", y: 2001, f: {} },
  ],
  books: [{ t: "Invented Tides: A Novel", st: "reading", cov: 42 }],
};
const row = (name: string, ...acts: string[]) => ({ name, acts: acts.map((a) => ({ name: a, emoji: "" })) });
const src = (name: string, ...acts: string[]) => coverOf(row(name, ...acts), shelf, DAY)?.src;

test("activities are read as Now asks about them", () => {
  assert.deepEqual(["Watch", "TV", "Movie night", "Gaming", "Reading", "Listen", "Walk", "Bread"].map(kindOf), ["watch", "watch", "watch", "game", "read", "listen", null, null]);
});

test("a movie by name gets its poster, however it's written", () => {
  const want = "https://images.justwatch.com/poster/123/s332/paper-moonship.jpg";
  for (const t of ["The Paper Moonship", "paper moonship", "Paper Moonship (1999)", "The Paper Moonship S2E3", "Paper Moonship, season 2"]) assert.equal(src(t, "Family", "Watch"), want, t);
  assert.equal(src("Paper Moonship (2005)", "Watch"), null);
});

test("two with one name: the year or the day it was seen says which, else no picture", () => {
  assert.match(src("Twice Told (1970)", "Watch")!, /poster\/1\//);
  assert.match(src("Twice Told", "Watch")!, /poster\/2\//);
  assert.equal(coverOf(row("Twice Told", "Watch"), shelf, "2026-06-11")?.src, null);
});

test("a book for reading and listening, by its title without the subtitle", () => {
  assert.equal(src("Invented Tides", "Reading"), "https://covers.openlibrary.org/b/id/42-M.jpg");
  assert.equal(src("Invented Tides", "Listen"), "https://covers.openlibrary.org/b/id/42-M.jpg");
});

test("the title stands in only when it names the thing", () => {
  assert.deepEqual(coverOf(row("Star Quest", "Game"), shelf, DAY), { title: "Star Quest", kind: "game", src: null });
  assert.equal(coverOf(row("No Picture", "Watch"), shelf, DAY)?.src, null);
  assert.equal(coverOf(row("Watch", "Watch"), shelf, DAY), null);
  assert.equal(coverOf(row("Fixing the lamp", "Making", "Listen"), shelf, DAY), null);
  assert.equal(coverOf(row("Pharmacy call", "Errands"), shelf, DAY), null);
});

test("only plain picture paths make an address", () => {
  assert.equal(posterUrl('1/a" onerror="x'), null);
  assert.equal(posterUrl("../../x"), null);
  assert.equal(bookUrl(0), null);
  assert.deepEqual(readTitle("A Quiet Room (1984)"), { name: "quiet room", year: 1984 });
});

test("a cover stands on its shelf, its title escaped", () => {
  const r: Row = { id: "e", start: 0, end: 3_600_000, running: false, kind: "did", name: "<b>Quest", acts: [{ name: "Game", emoji: "🎮" }], people: [], place: null, context: null, marks: [], photos: [] };
  const html = shelvesHTML([r], "UTC", new Set(), null, (x) => coverOf(x, shelf, DAY));
  assert.match(html, /class="cover game"[^>]*><span>&lt;b&gt;Quest<\/span><\/span>/);
});

test("a shelf with a cover is called by its name, its activities on the line below", () => {
  const r: Row = { id: "e", start: 0, end: 3_600_000, running: false, kind: "did", name: "Paper Moonship", acts: [{ name: "Family", emoji: "🎈" }, { name: "Watch", emoji: "📺" }], people: [], place: null, context: null, marks: [], photos: [] };
  assert.match(shelvesHTML([r], "UTC", new Set(), null, (x) => coverOf(x, shelf, DAY)), /<b>Paper Moonship<\/b>.*<p class="sd">Family \+ Watch · /);
});
