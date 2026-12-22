import assert from "node:assert/strict";
import { test } from "node:test";
import { HubClient, type Fetch } from "../src/hub/client.ts";
import { entry, la } from "./fixtures.ts";

class Mem { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }
const URL_ = "https://script.google.com/macros/s/TEST/exec";

/** A pretend hub: a log of rows, pages of `limit`, an epoch. */
function fakeHub(rows: unknown[], opts: { key?: string; epoch?: number } = {}) {
  const sent: any[] = [];
  const f: Fetch = async (_url, init) => {
    const body = JSON.parse(String(init.body));
    sent.push(body);
    if (body.key !== (opts.key ?? "k")) return { text: async () => JSON.stringify({ ok: false, error: "wrong key" }) };
    const epoch = opts.epoch ?? 0;
    const since = body.epoch === epoch ? body.since : 0;
    const page = rows.slice(since, since + body.limit).map((r, i) => ({ ...(r as object), seq: since + i + 1 }));
    const seq = since + page.length;
    return { text: async () => JSON.stringify({ ok: true, seq, last: rows.length, more: seq < rows.length, changes: page, epoch, sheetUrl: "https://docs.google.com/spreadsheets/d/x" }) };
  };
  return { f, sent };
}

test("sync reads every page, never pushes, remembers cursor, epoch and when", async () => {
  const rows = Array.from({ length: 1200 }, (_, i) => entry(`e${i}`, "a", la(9) + i * 1000));
  const hub = fakeHub(rows, { epoch: 3 });
  const store = new Mem();
  const c = new HubClient({ store, fetch: hub.f, now: () => la(10) });
  c.connect({ url: URL_, key: "k" });
  assert.equal(await c.sync(), true);
  assert.equal(hub.sent.length, 3);
  assert.ok(hub.sent.every((b) => Array.isArray(b.push) && b.push.length === 0));
  const st = JSON.parse(store.getItem("jonodash:hub:state")!);
  assert.equal(st.since, 1200);
  assert.equal(st.epoch, 3);
  assert.equal(c.view().lastSync, la(10));
  assert.equal(c.view().sheetUrl, "https://docs.google.com/spreadsheets/d/x");
  // the next sync starts where this one ended
  await c.sync();
  assert.equal(hub.sent.at(-1).since, 1200);
});

test("a wrong key is a calm problem, and the saved copy stays", async () => {
  const store = new Mem();
  const ok = fakeHub([entry("e1", "a", la(9))]);
  const c = new HubClient({ store, fetch: ok.f, now: () => la(10) });
  c.connect({ url: URL_, key: "k" });
  await c.sync();
  const bad = fakeHub([], { key: "other" });
  const c2 = new HubClient({ store, fetch: bad.f, now: () => la(11) });
  assert.equal(await c2.sync(), false);
  assert.equal(c2.view().problem, "key");
  assert.ok(c2.view().records.e1);
  assert.equal(c2.view().lastSync, la(10));
});

test("offline: no request, problem says so", async () => {
  const hub = fakeHub([]);
  const c = new HubClient({ store: new Mem(), fetch: hub.f, online: () => false });
  c.connect({ url: URL_, key: "k" });
  assert.equal(await c.sync(), false);
  assert.equal(c.view().problem, "offline");
  assert.equal(hub.sent.length, 0);
});

test("a different hub starts fresh; disconnect removes address, key and copy", async () => {
  const store = new Mem();
  const c = new HubClient({ store, fetch: fakeHub([entry("e1", "a", la(9))]).f, now: () => la(10) });
  c.connect({ url: URL_, key: "k" });
  await c.sync();
  c.connect({ url: "https://script.google.com/macros/s/OTHER/exec", key: "k" });
  assert.deepEqual(c.view().records, {});
  c.disconnect();
  assert.equal(store.getItem("jonodash:hub"), null);
  assert.equal(store.getItem("jonodash:hub:state"), null);
  assert.equal(c.view().connected, false);
});

test("something that isn't the hub", async () => {
  const c = new HubClient({ store: new Mem(), fetch: async () => ({ text: async () => "<html>sign in</html>" }) });
  assert.equal(await c.test({ url: URL_, key: "k" }), "not-hub");
});
