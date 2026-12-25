import assert from "node:assert/strict";
import { test } from "node:test";
import { sinceDay } from "../src/cooking/words.ts";
import { merge } from "../src/hub/records.ts";
import { clean, cook, freeKey, known, lines, link, matches, readRecipes, recipeId, recipeRecords, recipes, toTry, waiting } from "../src/logic/recipes.ts";
import { cookingTile } from "../src/tiles/cooking.ts";

// Invented recipes only.
let v = 1;
const rec = (key: string, c: Record<string, unknown>) => ({ k: "recipe", id: recipeId(key), v: v++, dev: "jd-aaaaaa", c });
const have = () => merge({}, [
  rec("moon-soup", { t: "Moon Soup", st: "know", ing: "2 cups stardust\nfeta", cooked: ["2026-05-01", "2026-03-01"] }),
  rec("cloud-pie", { t: "Cloud Pie", st: "know", fav: 1, cooked: ["2026-01-02"] }),
  rec("fog-cake", { t: "Fog Cake", st: "try", added: "2026-01-01" }), rec("bay-stew", { t: "Bay Stew", st: "try", added: "2026-02-01" }),
  rec("old-one", { t: "Old One", st: "gone" }),
]);

test("recipes: the two lists, in order, without removed ones", () => {
  const all = recipes(have());
  assert.deepEqual(known(all).map((r) => r.k), ["cloud-pie", "moon-soup"]);
  assert.deepEqual(toTry(all).map((r) => r.k), ["bay-stew", "fog-cake"]);
  assert.deepEqual(waiting(all).map((r) => r.k), ["cloud-pie", "moon-soup"]);
  assert.deepEqual(all.find((r) => r.k === "moon-soup")!.cooked, ["2026-03-01", "2026-05-01"]);
});

test("cooking one you wanted to try makes it one you know, once per day", () => {
  const r = recipes(have()).find((x) => x.k === "fog-cake")!;
  const c = cook(r, "2026-06-10");
  assert.deepEqual(c, { st: "know", cooked: ["2026-06-10"] });
  assert.deepEqual(cook({ ...r, ...c } as typeof r, "2026-06-10").cooked, ["2026-06-10"]);
});

test("search finds by ingredient, all words needed", () => {
  const all = recipes(have());
  assert.deepEqual(all.filter((r) => matches(r, "feta, star")).map((r) => r.k), ["moon-soup"]);
  assert.equal(all.filter((r) => matches(r, "")).length, 4);
  assert.equal(all.filter((r) => matches(r, "feta pie")).length, 0);
});

test("links, lines, keys, and junk in a record", () => {
  assert.equal(link("example.com/pie"), "https://example.com/pie");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "a pie", "pie", ""]) assert.equal(link(bad), "");
  assert.deepEqual(lines("Sauce:\n- 1 cup fog\n2. Stir\n\n2 eggs\n1.5 cups rice"), [{ text: "Sauce", head: true }, ...["1 cup fog", "Stir", "2 eggs", "1.5 cups rice"].map((text) => ({ text, head: false }))]);
  assert.equal(freeKey("Moon soup", recipes(have())), "moon-soup-2");
  assert.equal(freeKey("月", []), "recipe");
  assert.deepEqual(clean({ t: 5, st: "x", url: "javascript:alert(1)", mins: "9", cooked: ["nope", 3], note: {} }), { t: "Untitled", st: "try", cooked: [] });
});

test("a recipes file adds, and doesn't undo newer changes or removals", () => {
  assert.throws(() => readRecipes("nope"), /recipes file/);
  assert.throws(() => readRecipes('{"kind":"jono-movies"}'), /recipes file/);
  const r = merge({}, [rec("a", { t: "A", st: "gone", at: "2026-02-01" }), rec("b", { t: "B", st: "try", at: "2026-02-01" })]);
  const f = readRecipes(JSON.stringify({ kind: "jono-recipes", recipes: { a: { t: "A", st: "know", at: "2026-01-01" }, b: { t: "B2", st: "know", at: "2026-03-01" }, c: { t: "C", st: "know" }, "Bad Key": { t: "D" } } }));
  assert.deepEqual(recipeRecords(f, r).map((x) => [x.id, x.c.t]), [[recipeId("b"), "B2"], [recipeId("c"), "C"]]);
});

test("days in words, and the tile escapes", () => {
  assert.deepEqual(["2026-06-10", "2026-06-09", "2026-06-01", "2026-05-13", "2026-01-10"].map((d) => sinceDay(d, "2026-06-10")), ["today", "yesterday", "9 days ago", "4 weeks ago", "5 months ago"]);
  const html = cookingTile.today({ records: merge({}, [rec("x", { t: "<img src=x>", st: "try" })]), now: 0, tz: "UTC", connected: true, lastSync: null, sheetUrl: null });
  assert.ok(html.includes("&lt;img") && !html.includes("<img"));
});
