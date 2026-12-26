import assert from "node:assert/strict";
import { test } from "node:test";
import { TILES } from "../src/tiles/index.ts";
import { arrange, defineTiles, esc, type Tile, type TileContext } from "../src/tiles/registry.ts";

const t = (id: string, extra: Partial<Tile> = {}): Tile => ({ id, title: id.toUpperCase(), today: () => "", ...extra });

test("defineTiles refuses duplicates, bad ids, missing titles or views", () => {
  assert.throws(() => defineTiles([t("a"), t("a")]), /two tiles/i);
  assert.throws(() => defineTiles([t("Bad Id")]), /id/);
  assert.throws(() => defineTiles([t("a", { title: " " })]), /title/);
  assert.throws(() => defineTiles([{ id: "a", title: "A" } as Tile]), /today/);
  assert.equal(defineTiles([t("a"), t("b")]).length, 2);
});

test("arrange: saved order first, new tiles after, unknown ids ignored, hidden left out", () => {
  const list = [t("now"), t("plan"), t("garden"), t("library")];
  assert.deepEqual(arrange(list).map((x) => x.id), ["now", "plan", "garden", "library"]);
  assert.deepEqual(arrange(list, ["library", "gone", "now"]).map((x) => x.id), ["library", "now", "plan", "garden"]);
  assert.deepEqual(arrange(list, [], ["plan"]).map((x) => x.id), ["now", "garden", "library"]);
});

test("the dashboard's tiles: now, plan, the pages here, then the coming slots, all drawable with no data", () => {
  assert.deepEqual(TILES.map((x) => x.id), ["now", "plan", "trips", "inventory", "movies", "cooking", "books", "garden", "projects"]);
  const ctx: TileContext = { records: {}, now: Date.UTC(2026, 5, 10, 18), tz: "UTC", connected: true, lastSync: null, sheetUrl: null };
  for (const tile of TILES) {
    assert.equal(typeof tile.today(ctx), "string");
    assert.equal(typeof tile.today({ ...ctx, connected: false }), "string");
  }
  assert.equal(TILES.find((x) => x.id === "plan")!.link!(ctx)!.href, "https://jonomf.github.io/backplan-app/");
  assert.ok(TILES.filter((x) => x.status === "coming").every((x) => !x.link?.(ctx)));
});

test("tiles escape what comes from the hub", () => {
  assert.equal(esc(`<b a="1">&'`), "&lt;b a=&quot;1&quot;&gt;&amp;&#39;");
  const now = TILES.find((x) => x.id === "now")!;
  const html = now.today({
    records: { a: { k: "act", id: "a", v: 1, dev: "x", name: "<img src=x onerror=alert(1)>", emoji: "", color: null, group: "<b>" } as any,
      e: { k: "entry", id: "e", v: 1, dev: "x", act: "a", start: 0, extras: [], title: null } as any },
    now: 3_600_000, tz: "UTC", connected: true, lastSync: null, sheetUrl: null,
  });
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;b&gt;"));
});
