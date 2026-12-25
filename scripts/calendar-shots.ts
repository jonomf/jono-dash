// Screenshots of the shared calendar in the built app, with a pretend hub (invented data only):
// the dashboard's strips and the day page (day, week, another time zone), at 390 and 1280 px,
// every theme, light and dark. Also checks taps, arrow keys, touch target sizes, page errors and
// sideways scrolling. Run after `npm run build`: node scripts/calendar-shots.ts
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import { chromium, type Page } from "playwright-core";

const DIST = "dist";
const OUT = "shots/calendar";
const HUB = "https://script.google.com/macros/s/TEST-HUB/exec";
const TZ = "America/Los_Angeles";
// Wed 2026-06-10, 2:40pm in Los Angeles
const NOW = Date.UTC(2026, 5, 10, 21, 40);
const la = (h: number, mi = 0, d = 10) => Date.UTC(2026, 5, d, h + 7, mi);
const ARGB = (hex: string) => (0xff000000 | parseInt(hex, 16)) | 0;

let v = 1;
const act = (n: number, name: string, emoji: string, color: string, group: string) =>
  ({ k: "act", id: `ph-test01:a:${n}`, v: v++, dev: "ph-test01", name, emoji, color: ARGB(color), pos: n, show: true, group, archived: false });
let en = 0;
const entry = (a: number | "idle", start: number, extra = {}) =>
  ({ k: "entry", id: `ph-test01:e:${++en}`, v: v++, dev: "ph-test01", act: a === "idle" ? "idle" : `ph-test01:a:${a}`, start, links: [], ctx: null, title: null, extras: [], ...extra });
const plan = (id: string, name: string, deadline: number, steps: object[], state = "active") =>
  ({ k: "plan", id: `backplan:p:${id}`, v: v++, dev: "bp-test01", name, tz: TZ, deadline, state, steps });
const step = (planId: string, key: string, status: string, started: number | null, ended: number | null) =>
  ({ k: "step", id: `backplan:s:${planId}/${key}`, v: v++, dev: "bp-test01", plan: planId, step: key, status, started, ended, entry: null });

const morning = [
  { key: "m1", title: "Laundry", start: la(9), end: la(10), kind: "task", who: ["me"] },
  { key: "m2", title: "Call the pharmacy", start: la(9, 30), end: la(9, 45), kind: "task", who: ["me"] },
  { key: "m3", title: "Grocery list", start: la(10), end: la(10, 15), kind: "checklist", who: ["me"] },
  { key: "m4", title: "Walk to the market", start: la(10, 15), end: la(10, 35), kind: "leg", who: ["me"] },
  { key: "m5", title: "Shop", start: la(10, 35), end: la(11, 15), kind: "task", who: ["me"] },
  { key: "m6", title: "Walk home", start: la(11, 15), end: la(11, 35), kind: "leg", who: ["me"] },
];
const museum = [
  { key: "s1", title: "Pack a snack and water", start: la(13, 30), end: la(13, 45), kind: "checklist", who: ["me"] },
  { key: "s2", title: "Walk to the bus stop", start: la(13, 45), end: la(14, 0), kind: "leg", who: ["me"] },
  { key: "s3", title: "Bus downtown", start: la(14, 0), end: la(14, 35), kind: "leg", who: ["me"] },
  { key: "s4", title: "Slack", start: la(14, 35), end: la(14, 45), kind: "buffer", who: ["me"] },
  { key: "s5", title: "Pick up tickets at the desk", start: la(14, 45), end: la(15, 0), kind: "task", who: ["me"] },
  { key: "s6", title: "Gallery tour", start: la(15, 0), end: la(16, 30), kind: "task", who: ["me", "friend"] },
  { key: "s7", title: "Coffee after", start: la(16, 30), end: la(17, 0), kind: "task", who: ["me", "friend"] },
];

const LOG = [
  act(1, "Code", "💻", "2f7fb8", "Work"), act(2, "Walk", "🚶", "2f9e77", "Body"), act(3, "Lunch", "🍜", "e8a33b", "Life"),
  act(4, "Reading", "📖", "b07aa1", "Play"), act(5, "Errands", "🛒", "7a6a5f", "Life"), act(6, "Email", "✉️", "5b8db8", "Work"),
  act(7, "Chores", "🧺", "8c6bb1", "Life"), act(8, "Game", "🎮", "d1495b", "Play"),
  // the day before, and a late game across 4am
  entry(1, la(15, 0, 9)), entry(6, la(17, 0, 9)), entry(4, la(21, 0, 9)), entry("idle", la(23, 30, 9)),
  entry(8, la(3, 10)), entry("idle", la(4, 40)),
  entry(2, la(8, 10)),
  entry(7, la(9, 5), { plan: "errands/m1" }), entry(5, la(9, 50), { title: "Pharmacy call", plan: "errands/m2" }),
  entry(5, la(10, 5), { plan: "errands/m3" }), entry(2, la(10, 20), { plan: "errands/m4" }), entry(5, la(10, 45), { plan: "errands/m5" }),
  entry(2, la(11, 40), { plan: "errands/m6" }), entry(1, la(12, 0)), entry(3, la(12, 40)),
  entry(5, la(13, 32), { plan: "museum-day/s1" }), entry(2, la(13, 47), { plan: "museum-day/s2" }), entry(5, la(14, 5), { title: "Bus ride", plan: "museum-day/s3" }),
  plan("errands", "Saturday errands", la(11, 35), morning, "closed"),
  plan("museum-day", "Museum afternoon", la(15, 0), museum),
  step("errands", "m1", "done", la(9, 5), la(9, 50)), step("errands", "m3", "done", la(10, 5), la(10, 20)),
  step("errands", "m4", "done", la(10, 20), la(10, 45)), step("errands", "m5", "done", la(10, 45), la(11, 40)), step("errands", "m6", "done", la(11, 40), la(12, 0)),
  step("errands", "m2", "done", la(9, 50), la(10, 5)),
  step("museum-day", "s1", "done", la(13, 32), la(13, 47)), step("museum-day", "s2", "done", la(13, 47), la(14, 5)), step("museum-day", "s3", "doing", la(14, 5), null),
];

const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff", ".webmanifest": "application/manifest+json" };

async function mock(page: Page) {
  await page.route("http://local.test/**", (route) => {
    let p = new URL(route.request().url()).pathname.replace(/^\//, "") || "index.html";
    if (p.endsWith("/")) p += "index.html";
    const file = join(DIST, p);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
  });
  await page.route("https://script.google.com/**", async (route) => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.key !== "test-key") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: false, error: "wrong key" }) });
    const since = body.epoch === 1 ? body.since : 0;
    const rows = LOG.slice(since, since + body.limit).map((r, i) => ({ ...r, seq: since + i + 1 }));
    const seq = since + rows.length;
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, seq, last: LOG.length, more: seq < LOG.length, changes: rows, epoch: 1 }) });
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

async function open(size: (typeof sizes)[number], look: string, theme: string, path: string, ready: string) {
  const ctx = await browser.newContext({
    viewport: { width: size.width, height: size.height }, isMobile: size.mobile, hasTouch: size.mobile,
    timezoneId: TZ, locale: "en-US", colorScheme: look as "light" | "dark", serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(([url, theme, look]) => {
    localStorage.setItem("jonodash:hub", JSON.stringify({ url, key: "test-key" }));
    localStorage.setItem("jonodash:theme", theme);
    localStorage.setItem("jonodash:look", look);
  }, [HUB, theme, look] as const);
  await mock(page);
  await page.goto(`http://local.test/${path}`);
  await page.waitForSelector(ready, { timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page, errors };
}

async function check(page: Page, tag: string, errors: string[]) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (wide > 0) problems.push(`${tag}: scrolls sideways by ${wide}px`);
  problems.push(...errors.map((e) => `${tag}: ${e}`));
}

for (const size of sizes) for (const theme of themes) for (const look of ["light", "dark"]) {
  const tag = `${size.name}-${theme}-${look}`;
  // dashboard strips
  {
    const { ctx, page, errors } = await open(size, look, theme, "", ".plan-head .pname");
    await page.waitForSelector(".tile[data-tile=now] .cal-seg");
    await check(page, `${tag} dash`, errors);
    const strips = await page.$$eval(".cal-open", (els) => els.map((e) => e.getBoundingClientRect().height));
    if (strips.length !== 2 || strips.some((h) => h < 44)) problems.push(`${tag}: strips ${JSON.stringify(strips)}`);
    await page.locator(".tiles").screenshot({ path: `${OUT}/${tag}-dash.png` });
    await ctx.close();
  }
  // day page: day view
  {
    const { ctx, page, errors } = await open(size, look, theme, "day.html", ".cal-day .cal-b");
    await check(page, `${tag} day`, errors);
    await page.screenshot({ path: `${OUT}/${tag}-day.png` });
    if (theme === "fog" && look === "light") {
      // tap a late step: the detail says so
      await page.locator('.cal-b[data-cal-id="ph-test01:e:11"]').click();
      const d = await page.textContent("#detail");
      if (!/Planned as “Walk to the market”/.test(d ?? "") || !/5m late/.test(d ?? "")) problems.push(`${tag}: detail says "${d}"`);
      await page.screenshot({ path: `${OUT}/${tag}-day-picked.png`, fullPage: true });
      // touch targets on the phone: anything half an hour or longer is at least 44px tall (zoom in for shorter ones)
      if (size.mobile) {
        const small = await page.$$eval("button.cal-b", (els) => els.filter((e) => Number((e as HTMLElement).dataset.calMin) >= 30 && e.getBoundingClientRect().height < 43.5).length);
        if (small) problems.push(`${tag}: ${small} blocks of 30+ min under 44px tall`);
      }
      // arrows: down to the next in the track, right to the linked block
      await page.focus('.cal-b[data-cal-id="errands/m3"]');
      await page.keyboard.press("ArrowDown");
      const down = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.calId);
      if (down !== "errands/m4") problems.push(`${tag}: ArrowDown went to ${down}`);
      await page.keyboard.press("ArrowRight");
      const right = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.calId);
      if (right !== "ph-test01:e:11") problems.push(`${tag}: ArrowRight went to ${right}`);
    }
    await ctx.close();
  }
  // week view
  {
    const { ctx, page, errors } = await open(size, look, theme, "day.html#v=week", ".cal-week .cal-b");
    await check(page, `${tag} week`, errors);
    await page.screenshot({ path: `${OUT}/${tag}-week.png` });
    await ctx.close();
  }
}

// another time zone, and the day before (the late game across 4am)
for (const size of sizes) {
  const { ctx, page, errors } = await open(size, "light", "fog", "day.html#tz=Asia/Tokyo", ".cal-zone");
  await check(page, `${size.name} tokyo`, errors);
  await page.screenshot({ path: `${OUT}/${size.name}-tokyo.png` });
  await ctx.close();
  const y = await open(size, "dark", "canopy", "day.html#d=2026-06-09", ".cal-b.cut-e");
  await check(y.page, `${size.name} yesterday`, y.errors);
  await y.page.screenshot({ path: `${OUT}/${size.name}-yesterday.png` });
  await y.ctx.close();
}

await browser.close();
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`ok: screenshots in ${OUT}/`);
