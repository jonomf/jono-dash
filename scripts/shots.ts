// Screenshots of the built app with a pretend hub (invented data only), at phone and desktop
// widths, light and dark, every theme. Fails on page errors or sideways scrolling.
// Run after `npm run build`: node scripts/shots.ts   (CHROME=/path/to/chrome to pick a browser)
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import { chromium, type Page } from "playwright-core";

const DIST = "dist";
const OUT = "shots";
const HUB = "https://script.google.com/macros/s/TEST-HUB/exec";
const TZ = "America/Los_Angeles";
// Wed 2026-06-10, 2:40pm in Los Angeles
const NOW = Date.UTC(2026, 5, 10, 21, 40);
const la = (h: number, mi = 0) => Date.UTC(2026, 5, 10, h + 7, mi);
const ARGB = (hex: string) => (0xff000000 | parseInt(hex, 16)) | 0;

let v = 1;
const act = (n: number, name: string, emoji: string, color: string, group: string) =>
  ({ k: "act", id: `ph-test01:a:${n}`, v: v++, dev: "ph-test01", name, emoji, color: ARGB(color), pos: n, show: true, group, archived: false });
const entry = (n: number, a: number | "idle", start: number, extra = {}) =>
  ({ k: "entry", id: `ph-test01:e:${n}`, v: v++, dev: "ph-test01", act: a === "idle" ? "idle" : `ph-test01:a:${a}`, start, links: [], ctx: null, title: null, extras: [], ...extra });
const steps = [
  { key: "s1", title: "Pack a snack and water", start: la(13, 30), end: la(13, 45), kind: "checklist", who: ["me"] },
  { key: "s2", title: "Walk to the bus stop", start: la(13, 45), end: la(14, 0), kind: "leg", who: ["me"] },
  { key: "s3", title: "Bus downtown", start: la(14, 0), end: la(14, 35), kind: "leg", who: ["me"] },
  { key: "s4", title: "Slack", start: la(14, 35), end: la(14, 45), kind: "buffer", who: ["me"] },
  { key: "s5", title: "Pick up tickets at the desk", start: la(14, 45), end: la(15, 0), kind: "task", who: ["me"] },
  { key: "s6", title: "Gallery tour", start: la(15, 0), end: la(16, 30), kind: "task", who: ["me", "friend"] },
  { key: "s7", title: "Coffee after", start: la(16, 30), end: la(17, 0), kind: "task", who: ["me", "friend"] },
];
const step = (key: string, status: string, started: number | null, ended: number | null) =>
  ({ k: "step", id: `backplan:s:museum-day/${key}`, v: v++, dev: "bp-test01", plan: "museum-day", step: key, status, started, ended, entry: null });

const LOG: object[] = [
  act(1, "Code", "💻", "2f7fb8", "Work"), act(2, "Walk", "🚶", "2f9e77", "Body"), act(3, "Lunch", "🍜", "e8a33b", "Life"),
  act(4, "Reading", "📖", "b07aa1", "Play"), act(5, "Errands", "🛒", "7a6a5f", "Life"), act(6, "Email", "✉️", "5b8db8", "Work"),
  entry(1, 4, la(0, 30)), entry(2, "idle", la(1, 40)),
  entry(3, 2, la(8, 10)), entry(4, 1, la(9)), entry(5, 6, la(11, 15)), entry(6, 3, la(12, 20)), entry(7, 1, la(13, 0)),
  entry(8, 2, la(13, 45), { plan: "museum-day/s2" }), entry(9, 5, la(14, 5), { title: "Bus ride", extras: ["ph-test01:a:4"] }),
  { k: "moment", id: "ph-test01:m:1", v: v++, dev: "ph-test01", ts: la(9), kind: "note", text: "should be skipped" },
  { k: "plan", id: "backplan:p:museum-day", v: v++, dev: "bp-test01", name: "Museum afternoon", tz: TZ, deadline: la(15, 0), state: "active", steps },
  step("s1", "done", la(13, 30), la(13, 44)), step("s2", "done", la(13, 45), la(14, 2)), step("s3", "doing", la(14, 2), null),
];

const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff", ".webmanifest": "application/manifest+json" };

async function mock(page: Page, opts: { hubDown?: boolean } = {}) {
  await page.route("http://local.test/**", (route) => {
    let p = new URL(route.request().url()).pathname.replace(/^\//, "") || "index.html";
    if (p.endsWith("/")) p += "index.html";
    const file = join(DIST, p);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
  });
  await page.route("https://script.google.com/**", async (route) => {
    if (opts.hubDown) return route.abort();
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.key !== "test-key") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: false, error: "wrong key" }) });
    LOG.push(...body.push);
    const since = body.epoch === 1 ? body.since : 0;
    const page = LOG.slice(since, since + body.limit).map((r, i) => ({ ...r, seq: since + i + 1 }));
    const seq = since + page.length;
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, seq, last: LOG.length, more: seq < LOG.length, changes: page, epoch: 1 }) });
  });
}

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome" });
mkdirSync(OUT, { recursive: true });
const problems: string[] = [];
const sizes = [
  { name: "phone", width: 390, height: 844, mobile: true },
  { name: "desktop", width: 1280, height: 900, mobile: false },
];
const themes = (process.env.THEMES ?? "fog,panel,canopy").split(",");

async function open(size: (typeof sizes)[number], look: string, theme: string, connected = true, hubDown = false) {
  const ctx = await browser.newContext({
    viewport: { width: size.width, height: size.height }, isMobile: size.mobile, hasTouch: size.mobile,
    timezoneId: TZ, locale: "en-US", colorScheme: look as "light" | "dark", serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(([url, theme, look, connected]) => {
    if (connected) localStorage.setItem("jonodash:hub", JSON.stringify({ url, key: "test-key" }));
    localStorage.setItem("jonodash:theme", theme as string);
    localStorage.setItem("jonodash:look", look as string);
  }, [HUB, theme, look, connected] as const);
  await mock(page, { hubDown });
  await page.goto("http://local.test/");
  if (connected && !hubDown) await page.waitForSelector(".plan-head", { timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page, errors };
}

for (const size of sizes) for (const theme of themes) for (const look of ["light", "dark"]) {
  const { ctx, page, errors } = await open(size, look, theme);
  const tag = `${size.name}-${theme}-${look}`;
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (wide > 0) problems.push(`${tag}: scrolls sideways by ${wide}px`);
  problems.push(...errors.map((e) => `${tag}: ${e}`));
  await page.screenshot({ path: `${OUT}/${tag}.png`, fullPage: true });
  await ctx.close();
}

// not connected, and the settings dialog
{
  const { ctx, page, errors } = await open(sizes[0], "light", "fog", false);
  await page.screenshot({ path: `${OUT}/phone-unconnected.png`, fullPage: true });
  await page.click("#openSettings");
  await page.fill("#hubUrl", HUB);
  await page.fill("#hubKey", "test-key");
  await page.click("#testHub");
  await page.waitForSelector(".result.ok");
  await page.screenshot({ path: `${OUT}/phone-settings.png` });
  await page.click("#save");
  await page.waitForSelector(".plan-head");
  problems.push(...errors);
  await ctx.close();
}
// the hub can't be reached: last synced copy and its age
{
  const first = await open(sizes[1], "light", "fog");
  const saved = await first.page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
  await first.ctx.close();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: TZ, serviceWorkers: "block" });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW + 3 * 3_600_000);
  await page.addInitScript((s) => { for (const [k, v] of Object.entries(JSON.parse(s))) localStorage.setItem(k, v as string); }, saved);
  await mock(page, { hubDown: true });
  await page.goto("http://local.test/");
  await page.waitForSelector(".sync.warn");
  const text = await page.textContent("#sync");
  if (!/3 h ago/.test(text ?? "")) problems.push(`offline: sync line says "${text}"`);
  if (!(await page.$(".plan-head"))) problems.push("offline: saved plan not shown");
  await page.screenshot({ path: `${OUT}/desktop-offline.png`, fullPage: true });
  await ctx.close();
}

// the Movies page: load a file (invented movies), change one, and see it on another device
{
  const movies = Object.fromEntries(Array.from({ length: 40 }, (_, i) => {
    const k = `pretend-${i}`;
    return [k, { k, t: `Pretend Movie ${i + 1}`, y: 1980 + i, st: i % 3 ? "want" : "seen", lists: ["Pretend 100"], ...(i % 6 ? {} : { on: `2026-05-${String(i % 28 + 1).padStart(2, "0")}`, note: "Made up." }) }];
  }));
  const m = Object.fromEntries(Object.keys(movies).map((k, i) => [k, { rt: 80 + i, im: 6 + (i % 30) / 10, sv: i % 2 ? { netflix: "https://example.com/" } : {}, lib: [{ id: `x${i}`, f: "DVD", av: i % 4, tot: 5, held: 0 }] }]));
  const file = { kind: "jono-movies", list: { asof: "2026-06-01", services: ["netflix"], lists: ["Pretend 100"], groups: { pal: "With a friend" }, movies }, facts: { asof: "2026-06-02", m } };
  for (const size of sizes) {
    const { ctx, page, errors } = await open(size, "light", "fog");
    await page.goto("http://local.test/movies.html");
    if (size.name === "phone") {
      await page.waitForSelector("#empty:not([hidden])");
      await page.setInputFiles("input[data-file]", { name: "m.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
      await page.waitForSelector("#ngrid .mv");
      await page.click("#ngrid .mv");
      await page.click('#sheet [data-lib="want"]');
      await page.fill("#nt", "Typed");
      await page.click("#close");
      await page.waitForFunction(() => !localStorage.getItem("jonodash:hub:outbox") || localStorage.getItem("jonodash:hub:outbox") === "{}");
    } else await page.waitForSelector("#lib .lrow");
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wide > 0) problems.push(`movies ${size.name}: scrolls sideways by ${wide}px`);
    problems.push(...errors.map((e) => `movies ${size.name}: ${e}`));
    await page.screenshot({ path: `${OUT}/movies-${size.name}.png`, fullPage: true });
    await ctx.close();
  }
}

await browser.close();
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`ok: screenshots in ${OUT}/`);
