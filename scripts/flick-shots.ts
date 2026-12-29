// Flick on the web with a pretend hub and a pretend sheet (invented data only): what a swipe, a click and a key write,
// and how it looks. Run after `npm run build`: node scripts/flick-shots.ts   (CHROME=/path/to/chrome)
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { chromium, type Page } from "playwright-core";

const HUB = "https://script.google.com/macros/s/TEST-HUB/exec", MOM = "https://script.google.com/macros/s/TEST-MOM/exec";
const la = (h: number, mi = 0) => Date.UTC(2026, 5, 10, h + 7, mi), NOW = la(14, 40);
let v = 1;
const rec = (k: string, l: string, n: number, o: object) => ({ k, id: `ph-test01:${l}:${n}`, v: v++, dev: "ph-test01", ...o });
const act = (n: number, name: string, emoji: string, group: string) => rec("act", "a", n, { name, emoji, color: -13664328, pos: n, show: true, group, archived: false });
const link = (n: number, title: string, kind: string, emoji = "") => rec("link", "l", n, { title, kind, emoji, pos: n, archived: false });
const entry = (n: number, a: number, start: number, links: number[] = [], extras: number[] = []) => rec("entry", "e", n, { act: `ph-test01:a:${a}`, start, links: links.map((x) => `ph-test01:l:${x}`), ctx: null, title: null, extras: extras.map((x) => `ph-test01:a:${x}`) });
const moment = (n: number, ts: number, o: object) => rec("moment", "n", n, { ts, kind: "note", title: "", text: "", mood: null, entry: null, tags: [], refs: [], src: null, ...o });
const LOG: object[] = [
  act(1, "Code", "💻", "Work"), act(2, "Walk", "🚶", "Body"), act(3, "Lunch", "🍜", "Life"), act(4, "Reading", "📖", "Play"), act(5, "Errands", "🛒", "Life"), act(6, "Email", "✉️", "Work"), act(7, "Phone", "📱", "Life"),
  link(1, "Ana Pretend", "person"), link(2, "Bo", "person", "🐢"), link(3, "Cy Madeup", "person"), link(4, "Moon Base", "place"), link(5, "Bo's House", "place"),
  ...["great", "good", "meh", "bad", "awful"].map((name, i) => rec("mood", "o", i + 1, { name, level: i + 1, emoji: ["", "🙂", "", "", ""][i], pos: i, archived: false })), rec("tag", "t", 1, { name: "calm", emoji: "🌊", pos: 0, archived: false }),
  entry(1, 4, la(6)), entry(2, 2, la(7, 10), [1, 2]), entry(3, 1, la(8)), entry(4, 6, la(10, 15)), entry(5, 3, la(12, 20), [1, 3, 5]), entry(6, 1, la(13)), entry(7, 5, la(13, 30), [1, 2, 5], [2]),
  moment(1, la(9), { kind: "feeling", mood: "ph-test01:o:2", tags: ["ph-test01:t:1"] }), moment(2, la(14, 10), { kind: "event", text: "Invented", refs: [["activity", "ph-test01:a:7"], ["link", "ph-test01:l:3"]] }),
];
const FILE = { kind: "jono-things", at: "2026-06-01T00:00:00Z", docs: { flick: { mom: { title: "Mom", line: "how", pill: "call", ring: [
  { at: 0, label: "Asleep now", glyph: "😴", field: "sleep" }, { at: 2, label: "How is she", glyph: "❤️", field: "how", ask: "many", options: [["good", "Good"], ["ok", "Okay"]] },
  { at: 6, label: "Note", glyph: "📝", field: "notes", ask: "text" }, { at: 7, label: "More", glyph: "⋯", ring: [{ label: "Called", glyph: "📹", field: "call", toggle: true }] }] } } } };
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const problems: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) problems.push(what); };
mkdirSync("shots", { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome" });

async function open(w: number, h: number, theme: string, look: string, path: string, touch = false, set = true) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, timezoneId: "America/Los_Angeles", locale: "en-US", serviceWorkers: "block" });
  ctx.setDefaultTimeout(6000);
  const page = await ctx.newPage(), log = [...LOG], pushed: any[] = [], sheet: URLSearchParams[] = [], today: Record<string, string> = { how: "Good!", call: "FALSE" };
  await page.clock.setFixedTime(NOW);
  page.on("pageerror", (e) => problems.push(`${w} ${path}: ${e}`));
  if (set) await page.addInitScript(([hub, mom, theme, look]) => {
    localStorage.setItem("jonodash:hub", JSON.stringify({ url: hub, key: "k" })); localStorage.setItem("jonodash:mom", `${mom}?key=mk`);
    localStorage.setItem("jonodash:theme", theme); localStorage.setItem("jonodash:look", look);
  }, [HUB, MOM, theme, look]);
  await page.route("https://local.test/**", (r) => {
    const f = join("dist", new URL(r.request().url()).pathname.slice(1) || "index.html");
    return existsSync(f) ? r.fulfill({ contentType: TYPES[extname(f)] ?? "application/octet-stream", body: readFileSync(f) }) : r.fulfill({ status: 404, body: "" });
  });
  await page.route("https://script.google.com/**", (r) => {
    const text = r.request().postData() ?? "";
    if (r.request().url().startsWith(MOM)) {
      const p = new URLSearchParams(text);
      if (p.get("field") !== "status") { sheet.push(p); if (p.get("field") === "call") today.call = p.get("value")!.toUpperCase(); return r.fulfill({ contentType: "text/plain", body: `Saved ${p.get("field")}` }); }
      return r.fulfill({ contentType: "application/json", body: JSON.stringify({ sleep: { state: "awake" }, today, sheetUrl: "https://docs.google.com/spreadsheets/d/x" }) });
    }
    const b = JSON.parse(text);
    for (const x of b.push) { log.push(x); pushed.push(x); }
    const since = b.epoch === 1 ? b.since : 0;
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, seq: log.length, last: log.length, more: false, changes: log.slice(since), epoch: 1 }) });
  });
  await ctx.route(/^https:\/\/(?!script\.google|local\.test)/, (r) => r.fulfill({ contentType: "text/html", body: "elsewhere" }));
  await page.goto(`https://local.test/${path}`);
  if (set) await page.waitForSelector(".c-now .big i:text('🛒')");
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page, pushed, sheet };
}
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const until = async (f: () => unknown) => { for (let i = 0; i < 60 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); return f(); };
const load = async (page: Page) => {
  await page.click("#flickSettings");
  await page.setInputFiles('.fdlg [name="file"]', { name: "f.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(FILE)) });
  await page.waitForSelector("[data-file]:text('Loaded.')");
};
const spot = async (page: Page, x: number, y: number) => { const b = (await page.locator(".fpad").boundingBox())!; return [b.x + b.width * x, b.y + b.height * y] as const; };
async function swipe(page: Page, x: number, y: number, ...by: [number, number][]) {
  await page.locator(".fpad").scrollIntoViewIfNeeded();
  let [px, py] = await spot(page, x, y);
  await page.mouse.move(px, py);
  await page.mouse.down();
  for (const [dx, dy] of by) await page.mouse.move((px += dx), (py += dy), { steps: 6 });
}

{ // a laptop: every way in, and what it writes
  const { ctx, page, pushed, sheet } = await open(1280, 900, "fog", "light", "");
  await load(page);
  await page.screenshot({ path: "shots/flick-settings.png" });
  await page.click(".fdlg .primary");
  await page.waitForSelector(".cam");
  await page.waitForTimeout(150);
  await page.screenshot({ path: "shots/flick-laptop.png" });
  pushed.length = 0;
  await swipe(page, 0.8, 0.8, [60, -60]);
  await page.screenshot({ path: "shots/flick-swipe.png" }); // may be slower than a hold, so this stroke is thrown away
  await page.mouse.move(...(await spot(page, 0.8, 0.8)), { steps: 4 });
  await page.mouse.up();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Escape");
  pushed.length = 0;
  await swipe(page, 0.8, 0.8, [60, -60]);
  await page.mouse.up();
  check(await until(() => pushed.some((x) => x.k === "entry" && x.act === "ph-test01:a:1")), "swipe NE through Work didn't start Code");
  await page.waitForSelector(".ftoast .btn");
  await page.screenshot({ path: "shots/flick-undo.png" });
  await page.click(".ftoast .btn");
  check(await until(() => pushed.some((x) => x.k === "entry" && x.del)), "Undo didn't take it back");
  await page.waitForSelector(".c-now .big i:text('🛒')");
  pushed.length = 0;
  await swipe(page, 0.8, 0.8, [60, -60], [0, 70]); // NE into Work, then a turn
  const aimed = await page.textContent(".fring .mid h2");
  await page.mouse.up();
  check(aimed === "Work", `the turn did not go into Work: ${aimed}`)
  await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
  // a face
  await swipe(page, 0.9, 0.1, [60, 0]);
  await page.mouse.up();
  check(await until(() => pushed.some((x) => x.kind === "feeling" && x.mood === "ph-test01:o:1")), "a swipe right on Feeling didn't save great");
  // a tap opens the ring, its middle the details
  await page.mouse.click(...(await spot(page, 0.8, 0.8)));
  await page.waitForSelector(".fring .disc");
  await page.screenshot({ path: "shots/flick-ring.png" });
  await page.click(".fring .mid");
  await page.waitForSelector(".fdlg[open]");
  await page.screenshot({ path: "shots/flick-details.png" });
  await page.click(".fdlg .fchip:has-text('Cy Madeup')");
  await page.click(".fdlg .fchip:has-text('Moon Base')");
  await page.click(".fdlg .primary");
  check(await until(() => pushed.some((x) => x.id === "ph-test01:e:7" && x.links.includes("ph-test01:l:3") && x.links.includes("ph-test01:l:4") && !x.links.includes("ph-test01:l:5"))), "the details didn't change who and where");
  // an event
  await page.mouse.click(...(await spot(page, 0.8, 0.8)));
  const has = await page.$(".fring .slot:has-text('Something happened')");
  if (has) { await has.click(); await page.click(".fdlg .fchip:has-text('Phone')"); await page.fill(".fdlg textarea", "Made up"); await page.screenshot({ path: "shots/flick-event.png" }); await page.click(".fdlg .primary"); check(await until(() => pushed.some((x) => x.kind === "event" && x.text === "Made up")), "the event wasn't saved"); }
  else problems.push("no direction for events with four groups");
  // Mom: a swipe through More marks the call; asked things ask first
  await swipe(page, 0.2, 0.8, [-55, -55]);
  await page.mouse.up();
  check(await until(() => sheet.some((p) => p.get("field") === "call" && p.get("value") === "true" && p.get("key") === "mk")), "the call wasn't marked on the sheet");
  await page.waitForSelector(".cam.on");
  await swipe(page, 0.2, 0.8, [60, 0]);
  await page.mouse.up();
  await page.click(".fdlg .fchip:has-text('Okay')");
  await page.click(".fdlg .primary");
  check(await until(() => sheet.some((p) => p.get("field") === "how" && p.get("value") === "ok")), "how she is wasn't sent");
  // apps and tiles open pages; a habit is ticked
  for (const [what, go] of [["music.youtube.com/library", () => swipe(page, 0.4, 0.27, [-60, 0]).then(() => page.mouse.up())], ["play.pocketcasts.com", async () => page.mouse.click(...(await spot(page, 0.12, 0.12)))], ["claude.ai", () => swipe(page, 0.5, 0.5, [0, -60]).then(() => page.mouse.up())]] as const) {
    const [p] = await Promise.all([ctx.waitForEvent("page"), go()]);
    await p.waitForLoadState();
    check(p.url().includes(what), `${what} opened ${p.url()}`);
    await p.close();
  }
  await page.click('[data-tick="boreen"]');
  check(await until(() => pushed.some((x) => x.id === "jonodash:doc:flick/habit-boreen" && x.c.day === "2026-6-10")), "the habit wasn't ticked");
  // the keyboard alone
  pushed.length = 0;
  await page.focus(".z-feel");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  check(await until(() => pushed.some((x) => x.kind === "feeling" && x.mood === "ph-test01:o:3")), "Enter then Up on Feeling didn't save meh");
  // redrawing while a swipe is under way leaves it alone
  await swipe(page, 0.8, 0.8, [30, -30]);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(300);
  check(await page.isVisible(".fring .slot.hl"), "a sync dropped the swipe");
  await page.mouse.move(...(await spot(page, 0.8, 0.8)), { steps: 4 });
  await page.mouse.up();
  await ctx.close();
}
await Promise.all(([["ipad-page", 820, 1180, "canopy", "light", "flick.html", true], ["ipad-side", 1180, 820, "panel", "dark", "flick.html", true], ["phone", 390, 844, "fog", "dark", "", true], ["phone-page", 390, 844, "panel", "light", "flick.html", true], ["laptop-dark", 1280, 900, "canopy", "dark", "", false]] as const).map(async ([name, w, h, theme, look, path, touch]) => {
  const { ctx, page, pushed } = await open(w, h, theme, look, path, touch);
  await load(page);
  await page.click(".fdlg .primary");
  await page.waitForSelector(".cam");
  await page.waitForTimeout(150);
  check((await wide(page)) <= 0, `${name}: scrolls sideways by ${await wide(page)}`);
  await page.screenshot({ path: `shots/flick-${name}.png` });
  if (touch) { // a real finger, not a mouse
    await page.locator(".fpad").scrollIntoViewIfNeeded();
    const cdp = await ctx.newCDPSession(page), [x, y] = await spot(page, 0.8, 0.75), before = await page.evaluate(() => scrollY);
    const t = (type: string, p: object[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p } as never);
    pushed.length = 0;
    await t("touchStart", [{ x, y }]);
    for (let i = 1; i <= 8; i++) await t("touchMove", [{ x: x + i * 6, y: y - i * 6 }]);
    const off = await page.evaluate(() => [...document.querySelectorAll(".fring .slot .b")].filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; }).length);
    check(!off, `${name}: ${off} of the ring's items are off the screen`);
    await t("touchEnd", []);
    check(await until(() => pushed.some((r) => r.k === "entry" && r.act === "ph-test01:a:1")), `${name}: a finger's swipe didn't start Code`);
    await t("touchStart", [{ x, y }]);
    for (let i = 1; i <= 8; i++) await t("touchMove", [{ x: x + i * 6, y: y - i * 6 }]);
    await page.screenshot({ path: `shots/flick-${name}-finger.png` });
    await t("touchCancel", []);
    check((await page.evaluate(() => scrollY)) === before, `${name}: the swipe scrolled the page`);
  }
  await ctx.close();
}));
{ const { ctx, page } = await open(1280, 900, "fog", "light", "", false, false); await page.screenshot({ path: "shots/flick-unconnected.png" }); await page.locator(".fpad").scrollIntoViewIfNeeded(); await page.mouse.click(...(await spot(page, 0.2, 0.8))); await page.waitForSelector(".fdlg[open]"); await ctx.close(); }
await browser.close();
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log("ok: shots/flick-*.png");
