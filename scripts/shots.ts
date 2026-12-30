// Screenshots of the built app with a pretend hub (invented data only), at phone and desktop
// widths, light and dark, every theme. Fails on page errors or sideways scrolling.
// Run after `npm run build`: node scripts/shots.ts   (CHROME=/path/to/chrome to pick a browser)
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import { readFile, recordsFor } from "../src/logic/movies.ts";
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
  ...[["rad", 1], ["good", 2], ["meh", 3], ["bad", 4], ["awful", 5]].map(([name, level], i) =>
    ({ k: "mood", id: `ph-test01:o:${i + 1}`, v: v++, dev: "ph-test01", name, level, emoji: "", pos: i, archived: false })),
  { k: "moment", id: "ph-test01:m:1", v: v++, dev: "ph-test01", ts: la(9), kind: "note", text: "An invented note" },
  { k: "plan", id: "backplan:p:museum-day", v: v++, dev: "bp-test01", name: "Museum afternoon", tz: TZ, deadline: la(15, 0), state: "active", steps },
  step("s1", "done", la(13, 30), la(13, 44)), step("s2", "done", la(13, 45), la(14, 2)), step("s3", "doing", la(14, 2), null),
];

const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff", ".webmanifest": "application/manifest+json" };

async function mock(page: Page, opts: { hubDown?: boolean; pushed?: any[] } = {}) {
  const log: object[] = [...LOG];
  await page.route("http://local.test/**", (route) => {
    let p = new URL(route.request().url()).pathname.replace(/^\//, "") || "index.html";
    if (p.endsWith("/")) p += "index.html";
    const file = join(DIST, p);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
  });
  // covers: an invented picture for any of them
  await page.route(/^https:\/\/(images\.justwatch\.com|covers\.openlibrary\.org)\//, (route) => route.fulfill({ contentType: "image/svg+xml",
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="332" height="498"><rect width="332" height="498" fill="#20304a"/><circle cx="215" cy="130" r="62" fill="#f3dfb4"/><path d="M0 360q90-70 170-20t162-30v188H0z" fill="#b8583f"/></svg>` }));
  await page.route("https://script.google.com/**", async (route) => {
    if (opts.hubDown) return route.abort();
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.key !== "test-key") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: false, error: "wrong key" }) });
    for (const r of body.push ?? []) { log.push(r); opts.pushed?.push(r); if (/^(movies?|recipe|doc)$/.test((r as { k?: string }).k ?? "")) LOG.push(r); } // what the pages save shows on the next device too
    const since = body.epoch === 1 ? body.since : 0;
    const page = log.slice(since, since + body.limit).map((r, i) => ({ ...r, seq: since + i + 1 }));
    const seq = since + page.length;
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, seq, last: log.length, more: seq < log.length, changes: page, epoch: 1 }) });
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

async function open(size: (typeof sizes)[number], look: string, theme: string, connected = true, hubDown = false, path = "", pushed?: any[]) {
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
  await mock(page, { hubDown, pushed });
  await page.goto(`http://local.test/${path}`);
  if (connected && !hubDown && !path) await page.waitForSelector(".plan-head", { timeout: 10_000 });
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

// the timeline: people, feelings, a note and a one-off event
{
  const id = (l: string, n: number) => `ph-test01:${l}:${n}`;
  const rec = (k: string, l: string, n: number, o: object) => ({ k, id: id(l, n), v: v++, dev: "ph-test01", ...o });
  const link = (n: number, title: string, kind: string, emoji = "") => rec("link", "l", n, { title, kind, emoji, pos: n, archived: false });
  const moment = (n: number, ts: number, o: object) => rec("moment", "n", n, { ts, kind: "note", title: "", text: "", mood: null, entry: null, tags: [], refs: [], src: null, ...o });
  LOG.push(link(1, "Ana Pretend", "person"), link(2, "Bo", "person", "🐢"), link(3, "Cy Madeup", "person"), link(4, "Moon Base", "place", "🏠"),
    act(9, "Phone", "📱", "5b8db8", "Life"), rec("tag", "t", 1, { name: "calm", emoji: "🌊", pos: 0, archived: false }),
    entry(3, 2, la(8, 10), { links: [id("l", 1), id("l", 2)], extras: [id("a", 5)] }), entry(4, 1, la(9), { links: [id("l", 4)], title: "Drawing the timeline" }),
    entry(6, 3, la(12, 20), { links: [id("l", 1), id("l", 2), id("l", 3), id("l", 4)] }),
    moment(11, la(9, 40), { kind: "feeling", mood: id("o", 2), tags: [id("t", 1)] }), moment(12, la(10, 5), { text: "An invented note that is long enough to be cut off at the end of the line, so that it has to be opened.\nSecond line." }),
    moment(13, la(14, 20), { kind: "event", text: "Asked about the pretend tickets", refs: [["activity", id("a", 9)], ["link", id("l", 3)]] }));
  // an invented picture for one of them
  LOG.push({ k: "doc", id: "jonodash:doc:faces/0123456789abcdef", v: v++, dev: "ph-test01", c: { n: "Ana Pretend", m: "webp", p: "UklGRr4BAABXRUJQVlA4ILIBAABQDACdASpgAGAAPrVSpUqnJSQhq5dqcOAWiUAaaxYJcfmcLs5Tttrszp4MNCYsVsXi41JcJhibHjN4oLsGsT2zphafh0rr1rz4aJ7ra1zKpCv0liShLsMuJOsxi9H6C2w2zh7PESMl+zPjgAD+592fpyrICY0N1ks2twwhQnJ8zbU/419HHsH6RnY5Z3xBfPe1klXzm57WebeEv2Ppvsl4tdX21Ar2n+k4uVtrdCS2dLYVEgyuySuHbr22MDMmAvZTi6zPjxpctRBkU8fgUxEz1hAyS2dRWlCp/vBN/dpDKQzAdfJIY/vZrD+SU5ecG+uRhVR60L74ZGkiG7rfe6GwaFqPW+V8APwoRFno45YoNKUJ09AeAADD0QyCySVsRoTHlS351mrPOambqCdJo6gABGbzD0aRzQvIAA5E0XdkAH4IEJKI8AAmnXYDf+Zxh9VfF5ggqIgAjaRLokKbTgWZV9RUrshzoc7vPDjAPxCMW/t/+492agVSf1lXvjFF2+YNkXj2d9OI2pnzWOvXnCdEMk4wSjPLKsWNfL2i4vPK2XatcU6+J4g+1uHKegVG4AAAAA==" } });
  for (const size of sizes) for (const [theme, look] of [["fog", "light"], ["panel", "dark"], ["canopy", "light"]]) {
    const { ctx, page, errors } = await open(size, look, theme, true, false, "day.html#v=timeline");
    const tag = `timeline-${size.name}-${theme}`;
    await page.waitForSelector(".srow.running .mark.ev");
    await page.waitForTimeout(200);
    if (!(await page.$eval("#story", (e) => e.scrollTop + e.clientHeight >= e.scrollHeight - 2))) problems.push(`${tag}: today doesn't open at the latest`);
    await page.click(`[data-note="${id("n", 12)}"]`);
    if ((await page.getAttribute(`[data-note="${id("n", 12)}"]`, "aria-expanded")) !== "true") problems.push(`${tag}: the note didn't open`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wide > 0) problems.push(`${tag}: scrolls sideways by ${wide}px`);
    await page.screenshot({ path: `${OUT}/${tag}.png`, fullPage: true });
    await page.click('[data-view="day"]');
    if (!(await page.isVisible("#cal")) || (await page.isVisible("#story"))) problems.push(`${tag}: Day doesn't bring the calendar back`);
    await page.click('[data-view="timeline"]');
    await page.click("#prev");
    if ((await page.textContent("#story"))?.includes("Drawing the timeline")) problems.push(`${tag}: yesterday shows today`);
    problems.push(...errors.map((e) => `${tag}: ${e}`));
    await ctx.close();
  }
  // the same day as shelves
  for (const size of sizes) for (const look of ["light", "dark"]) {
    const { ctx, page, errors } = await open(size, look, look === "dark" ? "panel" : "fog", true, false, "day.html#v=shelves");
    const tag = `shelves-${size.name}-${look}`;
    await page.waitForSelector(".shelf.running .bit");
    await page.waitForTimeout(200);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wide > 0) problems.push(`${tag}: scrolls sideways by ${wide}px`);
    const out = await page.$$eval(".stand", (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    if (out) problems.push(`${tag}: ${out} shelves hold more than fits`);
    if (!(await page.$eval("#story", (e) => e.scrollTop + e.clientHeight >= e.scrollHeight - 2))) problems.push(`${tag}: today doesn't open at the latest`);
    await page.screenshot({ path: `${OUT}/${tag}.png` });
    await page.click(`[data-note="${id("n", 12)}"]`);
    if ((await page.getAttribute(`[data-note="${id("n", 12)}"]`, "aria-expanded")) !== "true") problems.push(`${tag}: the note didn't open`);
    await page.addStyleTag({ content: "#story{max-height:none!important}" });
    await page.locator(".cal-host").screenshot({ path: `${OUT}/${tag}-all.png` });
    problems.push(...errors.map((e) => `${tag}: ${e}`));
    await ctx.close();
  }
}

// covers on the shelves: a poster and a book from their pages, a title standing in, and a full shelf
{
  const keep = LOG.length;
  const id = (l: string, n: number) => `ph-test01:${l}:${n}`;
  const la9 = (h: number, mi = 0) => la(h, mi) - 24 * 3_600_000;
  const list = { asof: "2026-06-01", services: [], lists: [], groups: {}, movies: { moonship: { k: "moonship", t: "The Paper Moonship", y: 1999, st: "want" as const } } };
  const file = readFile(JSON.stringify({ kind: "jono-movies", list, facts: { asof: "2026-06-01", m: { moonship: { p: "123/paper-moonship" } } } }));
  LOG.push(...(await recordsFor(file, {}, 1)).map((r) => ({ ...r, v: v++, dev: "jd-test01" })),
    { k: "doc", id: "jonodash:doc:books/tides", v: v++, dev: "jd-test01", c: { t: "Invented Tides: A Novel", st: "reading", cov: 42 } },
    act(20, "Pretend family", "🎈", "a8447a", "Life"), act(21, "Watch", "📺", "33538c", "Play"), act(22, "Listen", "🎧", "7a4a2f", "Play"), act(23, "Game", "🎮", "2f8558", "Play"), act(24, "Snacks", "🍿", "dd9a2b", "Life"),
    entry(41, 23, la9(16), { title: "Star Quest and the Very Long Name" }), entry(42, 22, la9(17), { title: "Invented Tides" }),
    entry(43, 20, la9(19), { title: "Paper Moonship", extras: [id("a", 21), id("a", 24)], links: [id("l", 1), id("l", 2), id("l", 3), id("l", 4)] }), entry(44, "idle", la9(22)),
    ...[9, 24, 5].map((a, i) => ({ k: "moment", id: id("n", 40 + i), v: v++, dev: "ph-test01", ts: la9(20, i * 9), kind: "event", title: "", text: "", mood: null, entry: null, tags: [], refs: [["activity", id("a", a)]], src: null })));
  // his photos, invented: two on the movie's shelf, one from when nothing was on
  const photo = (n: number, ts: number, w: number, h: number, p: string, t = "") => ({ k: "doc", id: `jonodash:doc:photos/p${n}`, v: v++, dev: "ph-test01", c: { ts, w, h, m: "webp", p, ...(t ? { t } : {}) } });
  const WIDE = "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";
  const TALL = "UklGRtAEAABXRUJQVlA4IMQEAABQKgCdASrwAEABPsFgrlAnpaSiovcYwPAYCWVu4XEw2KCa756fmLekZsCyCQ1/APMA/U3rh+YDz//TH///T/yVLIJvI++P0Yj4bRj2A7QG6EFS5AX7HQAZAh6Hu3aeHSsCFICPIkppPaIzpt4fE0ntD7r7DYLP3nR+rsWMyzyU0ntDmV5/e5MsFgVrY4ZgofdfZ/eiU9uJR+l0rQ+6+FL6v65+okb0GwFwSmP5DuvtIv1ISxG9qklNJ4BynEDj2WYlbvxEw9faH0RgQULqc+zDDehnK7LrVzntD548S/Vk/QJVNVh+XtpwFcsmzCVicloXU6DWKIdj76njJKNfP5Wbq+kMv1ZPs9T4iTVUVtxAn9NJRrHMb2h919wTqPExQ+JpPaH3X2h919ofdfaH3X2h919u38PiaT2hzh/qZh1hSe051fVMw6wpPac62lvL13X2h919ofdfaH3GAAD+/Ie367kORvuwcoVfzqgM1ASUAA+IB4u9g04ABIrOABZ726bI0xkKnnlcsGgGZnDFtDc6YJh/vgk7NQK0WTIti4XmwaBBTWAhqg9wvpYLEydVZFJpZ0ekXMZSfqcYgHtwXTCHBT9ajWHzdqP7/aFkCwrgbhEk+rGnlQ7vHDXwL+ACeOSWF+3w9RKZErKjwuQAs0Ix/KcFQhpU9J+JEcb7/1POCuZWAEyiuv5up4IZjBc7gUw64rmWBHs8tA/Zk++VBcPaAD3nopRYTDjdcZwQw8QwNjEpmWqu9rtnknC9E0Ye7Vc8j3n2RBFxvB/cjU0mp56Xt833fkF4ikBieufum5zauxMaT1kCz707EW4gsV4DplpFl+4xVzWpEmQaUMJGurVmrcjN1/XYdY07DFcZ4nEGJYJpY0qt9T+jYiYp4XR50QPYrH7oUeQmTNyK9m6uq14LsWw97XbPrfaxrrXguxbfq4U794fXEgl1mE1v3hnerErV90K/GdR7XUIWt2/sbgXJPNkn2DbS715XU1D2l9PE9yj6CXD0Urab/X+BCJ0xeiFupBZt9W0/mGihd86A+zX6/2W9a8LPCTrA6ExmbapHodPIBK5XU1eQERCTjofX3NA3gImmmL8K4xJaU2ztG895pqmshqGPgGLuVUuOpHeF97KOoB7446DDnxpRQzcjQ7whClpLUD3d8azkpQePLLImQN8fyrmmVzKKygij4Av70XTFI9PG8H295G9m6uq14LsWw97XbPrfaxrrXguxbfq4U794fXEgl1mE1v3hnerErV90K/GdR6sBA3vKof+79WmT/xIbBb6uA2xrtQZtSxIay9DvCG+EYfArHl/hAdJGxrfhA8GUgFiBy/POiB5+VY4+oMb+YjR1vPzPIVSyGihUmk1PPS9vm+78gvEUgMT1tubVsxv6IMwgaOa2xSOHYUgYV7CXzYBVLrnD1MOFiSj0UKQwbnO3AarLjXbANwtunmm+mCdFTEysomu1C8NyNJDE9lpJHeia+SXuwO6fc8o88mBEq9ALQ5YG0H+11RTrYVHLqInb69fOGs0UADzp1AMcrYAynuwFB+3uPv/0MVNmHKSfJXElcQ5SE75mRJS6bg2uh9kQQUsx0cM3Eq7L8bSj5wZG7XhK8839tGa3CR2AKAAAAA==";
  LOG.push(photo(1, la9(19, 30), 320, 240, WIDE, "Pretend movie night"), photo(2, la9(20, 30), 240, 320, TALL), photo(3, la9(22, 40), 240, 320, TALL, "Pretend stars"),
    { k: "doc", id: "jonodash:doc:photos/p1/full", v: v++, dev: "ph-test01", c: { ts: la9(19, 30), f: "pretend-file-0001" } });
  for (const size of sizes) for (const look of ["light", "dark"]) {
    const pushed: any[] = [];
    const { ctx, page, errors } = await open(size, look, "fog", true, false, "day.html#d=2026-06-09&v=shelves", pushed);
    const tag = `covers-${size.name}-${look}`;
    await page.waitForSelector(".cover.watch img");
    if (!(await page.$$eval(".stand .pic img", (els) => els.length === 1 && (els[0] as HTMLImageElement).naturalWidth === 96))) problems.push(`${tag}: the picture isn't there`);
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>(".cover img")].every((i) => i.complete && i.naturalWidth > 0));
    const got = await page.$$eval(".cover", (els) => els.map((e) => `${e.classList[1]}${e.querySelector("img") ? "+" : ""}`).join(" "));
    if (got !== "game listen+ watch+") problems.push(`${tag}: covers are "${got}"`);
    const out = await page.$$eval(".stand", (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    if (out) problems.push(`${tag}: ${out} shelves hold more than fits`);
    await page.addStyleTag({ content: "#story{max-height:none!important}" });
    await page.locator(".cal-host").screenshot({ path: `${OUT}/${tag}.png` });
    const n = await page.$$eval(".print img", (els) => els.filter((e) => (e as HTMLImageElement).naturalWidth > 0).length);
    if (n !== 3) problems.push(`${tag}: ${n} photos of 3`);
    await page.locator('[data-shot="p1"]').click();
    await page.waitForSelector("#shot[open] img");
    if ((await page.getAttribute("#shot a", "href")) !== "https://drive.google.com/file/d/pretend-file-0001/view") problems.push(`${tag}: no way to the full photo`);
    await page.screenshot({ path: `${OUT}/photo-${size.name}-${look}.png` });
    await page.click("#shot [data-off]");
    if (!(await page.isVisible("#shot"))) problems.push(`${tag}: taken off without asking`);
    await page.click("#shot [data-off]");
    await page.waitForFunction(() => document.querySelectorAll(".print").length === 2);
    await page.waitForTimeout(300);
    const gone = pushed.filter((r) => r.del).map((r) => r.id).join(" ");
    if (gone !== "jonodash:doc:photos/p1 jonodash:doc:photos/p1/full") problems.push(`${tag}: took off "${gone}"`);
    // what the pages save goes into the log: the next one starts with it back
    for (let i = LOG.length - 1; i >= 0; i--) if (pushed.includes(LOG[i])) LOG.splice(i, 1);
    await page.click('[data-view="timeline"]');
    if ((await page.$$(".shots .print")).length !== 2) problems.push(`${tag}: the timeline hasn't got the photos`);
    problems.push(...errors.map((e) => `${tag}: ${e}`));
    await ctx.close();
  }
  LOG.length = keep;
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
      await page.waitForFunction(() => !localStorage.getItem("jonodash:hub:outbox") || localStorage.getItem("jonodash:hub:outbox") === "[]");
    } else await page.waitForSelector("#lib .lrow");
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wide > 0) problems.push(`movies ${size.name}: scrolls sideways by ${wide}px`);
    problems.push(...errors.map((e) => `movies ${size.name}: ${e}`));
    await page.screenshot({ path: `${OUT}/movies-${size.name}.png`, fullPage: true });
    await ctx.close();
  }
}

// the Cooking page: load a file (invented recipes), cook one, add one, edit it, and see it all on another device
{
  const names = ["Moon Soup", "Cloud Pie", "Fog Cake", "Bay Stew", "Pretend Noodles", "Lantern Rice"];
  const recipes = Object.fromEntries(names.map((t, i) => [t.toLowerCase().replace(" ", "-"), { t, st: i % 2 ? "know" : "try", from: i % 3 ? "" : "A friend", url: i % 3 ? "https://example.com/recipe" : "", mins: 20 + i * 15, serves: "4",
    ing: "2 cups stardust\n1 onion\nSauce:\n1 spoon fog", steps: "Chop the onion.\nStir everything together and wait until it glows.", note: "Made up.", fav: i === 1 ? 1 : 0, cooked: i % 2 ? [`2026-0${i}-12`] : [] }]));
  const text = JSON.stringify({ kind: "jono-recipes", recipes });
  for (const size of sizes) for (const look of ["light", "dark"]) {
    const tag = `cooking-${size.name}-${look}`, first = size.name === "phone" && look === "light";
    const { ctx, page, errors } = await open(size, look, look === "dark" ? "canopy" : "fog");
    await page.goto("http://local.test/cooking.html");
    if (first) {
      await page.setInputFiles("#file", { name: "r.json", mimeType: "application/json", buffer: Buffer.from(text) });
      await page.waitForSelector("#tlist .rc");
      await page.click('#tlist [data-k="moon-soup"]');
      await page.click("[data-cook]");
      await page.waitForSelector('#klist [data-k="moon-soup"]', { state: "attached" });
      await page.click("#close");
      await page.fill("#at", "Typed Toast");
      await page.fill("#au", "example.com/toast");
      await page.click('[data-as="try"]');
      await page.click("[data-addk]");
      await page.fill('[name="ing"]', "2 slices bread");
      await page.keyboard.press("Escape"); // closing keeps what was typed
      await page.fill("#q", "bread");
      if ((await page.locator("main .rc").count()) !== 1) problems.push(`${tag}: searching an ingredient didn't find the one recipe`);
      await page.fill("#q", "");
      await page.waitForFunction(() => localStorage.getItem("jonodash:hub:outbox") === "[]");
    }
    await page.waitForSelector('#tlist [data-k="typed-toast"]');
    if (!(await page.$('#klist [data-k="moon-soup"]'))) problems.push(`${tag}: the cooked recipe isn't with the known ones`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wide > 0) problems.push(`${tag}: scrolls sideways by ${wide}px`);
    await page.screenshot({ path: `${OUT}/${tag}.png`, fullPage: true });
    await page.click('[data-k="moon-soup"]');
    await page.check("[data-tick]");
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${OUT}/${tag}-open.png` });
    await page.click("[data-edit]");
    await page.screenshot({ path: `${OUT}/${tag}-edit.png` });
    await page.click("[data-cancel]");
    await page.click("#close");
    if (size.name === "desktop") { await page.goto("http://local.test/"); await page.waitForSelector(".duo"); await page.screenshot({ path: `${OUT}/${tag}-tile.png`, fullPage: true }); }
    problems.push(...errors.map((e) => `${tag}: ${e}`));
    await ctx.close();
  }
}

// Trips, Inventory and Books: load a file (invented things), pack one, and see it on another device
{
  const file = { kind: "jono-things", at: "2026-06-01T00:00:00.000Z", docs: {
    inventory: Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`thing-${i}`, { name: `Pretend Thing ${i + 1}`, group: i % 2 ? "Gear" : "Computers", kind: i % 2 ? "audio" : "laptop", status: i ? (i % 5 ? "have" : "coming") : "active", ...(i ? {} : { slot: "Main" }), place: i % 3 ? "Moon Base" : "Mars Shed", placeAt: i % 4 ? "2026-05-30" : "2025-01" }])),
    trips: { moon: { name: "Moon trip", start: "2026-06-12", end: "2026-06-15", from: "Earth", to: "Moon", legs: { a: { type: "flight", title: "MB 1", from: "SFO", to: "BOS", dep: "2026-06-12T09:00", arr: "2026-06-12T17:30", conf: "ABC123" } }, todo: { x: { t: "Wave at the moon", o: 1 } } } },
    packing: { usual: { secs: ["Clothes", "Electronics"], cities: ["Earth", "Moon"], items: { hat: { n: "Hat", sec: "Clothes", o: 1 }, lamp: { n: "Pretend Thing 2", sec: "Electronics", inv: "thing-1", o: 2 } } } },
    books: { one: { t: "Pretend Book One", a: "A. Writer", st: "read", r: 1, note: "Made up.", ser: "Pretend", n: 1 }, two: { t: "Pretend Book Two", a: "A. Writer", st: "reading", due: "2026-06-12", ser: "Pretend", n: 2, src: "libby" }, three: { t: "Another", st: "want" } },
  } };
  for (const [n, size] of sizes.entries()) for (const look of n ? ["light", "dark"] : ["light"]) for (const name of ["trips", "inventory", "books"]) {
    const { ctx, page, errors } = await open(size, look, look === "dark" ? "canopy" : "fog");
    const tag = `${name}-${size.name}-${look}`;
    await page.goto(`http://local.test/${name}.html`);
    if (!n && name === "trips") {
      await page.waitForSelector("#empty:not([hidden])");
      await page.setInputFiles("input[data-things]", { name: "t.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
      await page.click('[data-ln="lamp"]');
      await page.waitForFunction(() => localStorage.getItem("jonodash:hub:outbox") === "[]");
    }
    await page.waitForSelector(name === "trips" ? '[data-ln="lamp"][aria-checked="true"]' : name === "inventory" ? '#places [data-k="thing-1"]' : '#reading [data-k="two"]', { state: "attached" });
    if (name === "inventory" && !(await page.textContent("#places"))?.includes("My Backpack")) problems.push(`${tag}: the packed thing didn't move to the bag`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wide > 0) problems.push(`${tag}: scrolls sideways by ${wide}px`);
    await page.screenshot({ path: `${OUT}/${tag}.png`, fullPage: true });
    problems.push(...errors.map((e) => `${tag}: ${e}`));
    await ctx.close();
  }
}

// ---------------------------------------------------------------- the doing ring
const ringSize = { name: "ring", width: 460, height: 460, mobile: false };
const settle = (page: Page) => page.waitForFunction(() => !document.querySelector(".ring .disc .sub")?.textContent?.includes("Connect"));
async function ringChecks(tag: string, page: Page, errors: string[]) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (wide > 0) problems.push(`${tag}: scrolls sideways by ${wide}px`);
  // every label inside the window
  const out = await page.evaluate(() => [...document.querySelectorAll(".ring .slot .l, .ring .slot .b")].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.left < 0 || r.top < 0 || r.right > window.innerWidth || r.bottom > window.innerHeight;
  }).map((e) => e.textContent));
  if (out.length) problems.push(`${tag}: outside the window: ${out.join(", ")}`);
  problems.push(...errors.map((e) => `${tag}: ${e}`));
}
// over the dashboard, at 1280, light and dark, every theme
for (const theme of themes) for (const look of ["light", "dark"]) {
  const { ctx, page, errors } = await open(sizes[1], look, theme);
  await page.keyboard.press("n");
  await page.waitForSelector(".ring .disc");
  await settle(page);
  const tag = `ring-desktop-${theme}-${look}`;
  await ringChecks(tag, page, errors);
  await page.screenshot({ path: `${OUT}/${tag}.png` });
  await ctx.close();
}
// the app's ring window (ring.html at 460 x 460): first ring, a group, the faces, a note
for (const look of ["light", "dark"]) {
  const pushed: any[] = [];
  const { ctx, page, errors } = await open(ringSize, look, "fog", true, false, "ring.html", pushed);
  await page.waitForSelector(".ring .disc");
  await settle(page);
  const tag = `ring-window-${look}`;
  await ringChecks(tag, page, errors);
  await page.screenshot({ path: `${OUT}/${tag}.png` });
  // a flick: into the middle, out to NE (Work), on into its first activity (straight on)
  await page.mouse.move(230, 230);
  await page.mouse.move(236, 224);
  await page.mouse.move(250, 210, { steps: 3 });
  await page.screenshot({ path: `${OUT}/${tag}-aiming.png` });
  await page.mouse.move(300, 160, { steps: 4 });
  await page.waitForSelector(".ring .mid h2:text('Work')");
  await page.screenshot({ path: `${OUT}/${tag}-group.png` });
  await page.mouse.move(380, 80, { steps: 4 });
  await page.waitForSelector(".ring .disc.feel");
  await page.screenshot({ path: `${OUT}/${tag}-feel.png` });
  await page.keyboard.press("Digit4");
  await page.waitForSelector(".ring .disc.done");
  await page.screenshot({ path: `${OUT}/${tag}-done.png` });
  await page.waitForFunction(() => document.querySelector(".ring")?.hasAttribute("hidden"), null, { timeout: 5000 });
  // wait for the push
  for (let i = 0; i < 50 && pushed.length < 2; i++) await page.waitForTimeout(100);
  const e = pushed.find((r) => r.k === "entry"), m = pushed.find((r) => r.k === "moment");
  if (!e || e.act !== "ph-test01:a:1" || !/^jd-[0-9a-f]{6}:e:/.test(e.id) || e.start !== NOW) problems.push(`${tag}: the flick didn't push Code: ${JSON.stringify(pushed)}`);
  if (!m || m.kind !== "feeling" || m.mood !== "ph-test01:o:2" || m.entry !== e?.id) problems.push(`${tag}: the face didn't push a feeling: ${JSON.stringify(m)}`);
  // keys: N again, then 7 on the number pad is Add a note
  await page.keyboard.press("n");
  await page.waitForSelector(".ring .disc.doing");
  await page.keyboard.press("Numpad7");
  await page.waitForSelector(".ring textarea");
  await page.keyboard.type("Invented test note");
  await page.screenshot({ path: `${OUT}/${tag}-note.png` });
  await page.keyboard.press("Enter");
  await page.waitForSelector(".ring .disc.done");
  // and Enter is the planned step
  await page.waitForFunction(() => document.querySelector(".ring")?.hasAttribute("hidden"), null, { timeout: 5000 });
  await page.keyboard.press("n");
  await page.waitForSelector(".ring .disc.doing");
  const upLabel = await page.textContent(".ring .slot.up .l");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".ring .disc.feel");
  await page.keyboard.press("Escape");
  for (let i = 0; i < 50 && pushed.length < 5; i++) await page.waitForTimeout(100);
  const note = pushed.find((r) => r.k === "moment" && r.kind === "note");
  if (!note || note.text !== "Invented test note") problems.push(`${tag}: the note wasn't pushed`);
  const st = pushed.filter((r) => r.k === "step").at(-1);
  if (!st || st.status !== "doing" || !upLabel) problems.push(`${tag}: Enter didn't start the planned step (${upLabel}): ${JSON.stringify(st)}`);
  problems.push(...errors.map((x) => `${tag}: ${x}`));
  await ctx.close();
}

await browser.close();
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`ok: screenshots in ${OUT}/`);
