import assert from "node:assert/strict";
import { test } from "node:test";
import { HubClient, type Fetch } from "../src/hub/client.ts";
import { emptyState, merge, type Records } from "../src/hub/records.ts";
import { CHUNK, daysTo, https, keyFor, mine, movies, onList, pack, pieces, PREFS_KEY, readFile, recId, recordsFor, score, services, unpack, type MovieData, type MovieList, type MoviesFile } from "../src/logic/movies.ts";

// Invented movies only.
const list: MovieList = {
  asof: "2026-06-01", services: ["netflix"], lists: ["Pretend 100"], groups: { pal: "With a friend" },
  movies: {
    "the-long-tide-1999": { k: "the-long-tide-1999", t: "The Long Tide", y: 1999, st: "want", lists: ["Pretend 100"] },
    "paper-moons-2020": { k: "paper-moons-2020", t: "Paper Moons", y: 2020, st: "seen", r: 1 },
  },
};
const facts = { asof: "2026-06-02", m: { "the-long-tide-1999": { rt: 95, im: 8, tm: 90, sv: { netflix: "https://example.com/1", hulu: "https://example.com/2" } } } };
const file: MoviesFile = { kind: "jono-movies", list, facts };
const data: MovieData = { list, facts };
let v = 1;
const rec = (r: Record<string, any>) => ({ v: v++, dev: "jd-aaaaaa", ...r });

test("pack and unpack: a long list goes in pieces a hub cell can hold, and comes back whole", async () => {
  const big = { ...list, movies: Object.fromEntries(Array.from({ length: 4000 }, (_, i) => { const k = `m-${i}`; return [k, { k, t: `${Math.sin(i)} ${Math.cos(i)}`, y: 1900 + (i % 120), st: "want" as const }]; })) };
  const recs = await pack("list", big, 5);
  assert.ok(recs.length > 1);
  assert.ok(recs.every((r) => JSON.stringify(r).length < 49_000 && r.z.length <= CHUNK));
  const have = merge({}, recs.map(rec));
  assert.deepEqual(await unpack(pieces(have, "list")!), big);
  // a shorter list deletes the pieces left over; pieces of two versions never mix
  const next = await pack("list", list, 6, have);
  assert.equal(next.filter((r) => r.del).length, recs.length - 1);
  assert.equal(pieces(merge(have, [rec((await pack("list", { ...big, asof: "x" }, 7))[0])]), "list"), null);
  assert.deepEqual(await unpack(pieces(merge(have, next.map(rec)), "list")!), list);
});

test("movies: changes go on top of the list, added ones show, removed ones don't", () => {
  const r = merge({}, [
    rec({ k: "movie", id: recId("the-long-tide-1999"), c: { st: "seen", r: -1, note: "Damp" } }),
    rec({ k: "movie", id: recId("new-one-2001"), c: { t: "New One", y: 2001, st: "want" } }),
    rec({ k: "movie", id: recId("paper-moons-2020"), c: { st: "gone" } }),
    rec({ k: "movie", id: recId(PREFS_KEY), c: { on: ["hulu"] } }),
  ]);
  const all = movies(data, r);
  assert.deepEqual(all.map((m) => m.k).sort(), ["new-one-2001", "the-long-tide-1999"]);
  const tide = all.find((m) => m.k === "the-long-tide-1999")!;
  assert.equal(tide.st, "seen");
  assert.equal(tide.t, "The Long Tide");
  assert.deepEqual(services(data, r), ["hulu"]);
  assert.deepEqual(mine(tide, services(data, r)), ["hulu"]);
  assert.deepEqual(services(data, {}), ["netflix"]);
  assert.equal(score(tide), 85);
});

test("a movies file: checked, and changes on the page win over older ones in it", async () => {
  assert.throws(() => readFile("nope"), /movies file/);
  assert.throws(() => readFile('{"kind":"other"}'), /movies file/);
  const f = readFile(JSON.stringify({ ...file, changes: { a: { st: "seen", at: "2026-01-01" }, b: { st: "seen", at: "2026-03-01" } } }));
  const have = merge({}, [rec({ k: "movie", id: recId("a"), c: { st: "want", at: "2026-02-01" } }), rec({ k: "movie", id: recId("b"), c: { st: "want", at: "2026-02-01" } })]);
  assert.deepEqual((await recordsFor(f, have, 1)).filter((r) => r.k === "movie").map((r) => r.id), [recId("b")]);
});

test("small things: keys, days, links", () => {
  assert.equal(keyFor("Señor Pérez's Día!", 1987), "senor-perezs-dia-1987");
  assert.equal(keyFor("映画", null), "movie");
  assert.equal(daysTo("2026-06-12", new Date(2026, 5, 10, 23)), 2);
  assert.equal(daysTo("2026-06-09", new Date(2026, 5, 10, 1)), -1);
  assert.equal(https("javascript:alert(1)"), "");
});

// ---- the outbox
class Mem { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, x: string) { this.m.set(k, x); } removeItem(k: string) { this.m.delete(k); } }
const URL_ = "https://script.google.com/macros/s/TEST/exec";
function hub() {
  const rows: any[] = [], sent: any[] = [];
  let down = false;
  const f: Fetch = async (_u, init) => {
    if (down) throw new Error("down");
    const b = JSON.parse(String(init.body));
    sent.push(b);
    rows.push(...b.push);
    const page = rows.slice(b.since, b.since + b.limit);
    return { text: async () => JSON.stringify({ ok: true, seq: b.since + page.length, last: rows.length, more: b.since + page.length < rows.length, changes: page, epoch: 0 }) };
  };
  return { f, rows, sent, down: (x: boolean) => { down = x; } };
}

test("saved changes show at once, wait while the hub is away, then reach another device", async () => {
  const h = hub(), store = new Mem();
  const a = new HubClient({ store, fetch: h.f, now: () => 1000 });
  a.save([{ k: "movie", id: recId("x"), c: { st: "seen" } }]); // before any hub is set up
  assert.equal(a.view().waiting, 1);
  assert.ok(a.view().records[recId("x")]);
  a.connect({ url: URL_, key: "k" });
  h.down(true);
  assert.equal(await a.sync(), false);
  assert.equal(a.view().waiting, 1);
  h.down(false);
  assert.equal(await a.sync(), true);
  assert.equal(a.view().waiting, 0);
  assert.equal(h.rows.length, 1);
  // the same clock, a second change: still a newer version
  a.save([{ k: "movie", id: recId("x"), c: { st: "want" } }]);
  assert.equal(await a.sync(), true);
  const b = new HubClient({ store: new Mem(), fetch: h.f, now: () => 2000 });
  b.connect({ url: URL_, key: "k" });
  await b.sync();
  assert.deepEqual((b.view().records[recId("x")] as any).c, { st: "want" });
});

test("a big batch goes in several requests, and a change made meanwhile isn't lost", async () => {
  const h = hub();
  let c!: HubClient, once = true;
  const f: Fetch = async (u, i) => {
    const r = await h.f(u, i);
    if (once) { once = false; c.save([{ k: "movie", id: recId("m0"), c: { r: 1 } }]); }
    return r;
  };
  c = new HubClient({ store: new Mem(), fetch: f, now: () => 1000 });
  c.connect({ url: URL_, key: "k" });
  c.save(Array.from({ length: 120 }, (_, i) => ({ k: "movie", id: recId(`m${i}`), c: { r: 0 } })));
  assert.equal(await c.sync(), true);
  assert.ok(h.sent.every((b) => b.push.length <= 50));
  assert.equal(c.view().waiting, 0);
  assert.deepEqual(h.rows.filter((r) => r.id === recId("m0")).at(-1).c, { r: 1 });
});

test("a browser that read the hub before movies were kept reads it once more", async () => {
  const h = hub(), store = new Mem();
  h.rows.push(rec({ k: "movie", id: recId("x"), c: { st: "seen" } }));
  const { reads: _, ...old } = { ...emptyState(), since: 1, records: {} as Records };
  store.setItem("jonodash:hub:state", JSON.stringify(old));
  const c = new HubClient({ store, fetch: h.f, now: () => 1 });
  c.connect({ url: URL_, key: "k" });
  await c.sync();
  assert.ok(c.view().records[recId("x")]);
  await c.sync();
  assert.equal(h.sent.at(-1).since, 1);
});

test("a ranked list goes by place, any other by year", () => {
  const m = (t: string, y: number, n?: number) => ({ k: t, t, y, st: "want" as const, lists: ["Top"], ...(n ? { nth: { Top: n } } : {}), f: {} });
  assert.deepEqual(onList([m("c", 1990, 2), m("d", 2020, 1)], "Top").map((x) => x.t), ["d", "c"]);
  assert.deepEqual(onList([m("c", 1990), m("a", 1950)], "Top").map((x) => x.t), ["a", "c"]);
  assert.equal(onList([m("c", 1990)], "Other").length, 0);
});
