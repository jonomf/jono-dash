// The shared calendar's arithmetic and HTML. Invented data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calendarHTML, clip, columns, compare, dayWindow, deltaBadge, hourMarks, startWords, stripWindow, wallFrac, weekDays, zoneNote,
  type CalBlock,
} from "../src/calendar/index.ts";
import { HOUR, MIN, wallOf } from "../src/calendar/zone.ts";
import { la, LA, TOKYO } from "./fixtures.ts";

const b = (id: string, start: number, end: number, extra: Partial<CalBlock> = {}): CalBlock =>
  ({ id, start, end, title: id, kind: "task", status: "done", ...extra });
const hours = (w: { start: number; end: number }) => (w.end - w.start) / HOUR;

test("day windows: 24 h, 23 h on the spring change, 25 h on the autumn one", () => {
  assert.equal(hours(dayWindow(la(12), LA)), 24);
  assert.equal(hours(dayWindow(Date.UTC(2026, 2, 8, 20), LA)), 23); // Mar 8, midnight days
  assert.equal(hours(dayWindow(Date.UTC(2026, 10, 1, 20), LA)), 25); // Nov 1
  // with 4am days the change (2am) falls in the day before
  assert.equal(hours(dayWindow(Date.UTC(2026, 2, 8, 9), LA, 4)), 23); // 1am Mar 8 belongs to Mar 7
  assert.equal(hours(dayWindow(Date.UTC(2026, 2, 8, 20), LA, 4)), 24);
  assert.equal(hours(dayWindow(Date.UTC(2026, 10, 1, 7), LA, 4)), 25); // midnight Nov 1 belongs to Oct 31
  assert.equal(hours(dayWindow(Date.UTC(2026, 2, 8, 20), TOKYO)), 24); // no DST there
});

test("hour marks: one per real hour; the repeated hour says so, the skipped one leaves a jump", () => {
  const spring = hourMarks(dayWindow(Date.UTC(2026, 2, 8, 20), LA), LA);
  assert.equal(spring.length, 23);
  assert.deepEqual(spring.slice(0, 4).map((m) => m.label), ["0", "1", "3", "4"]);
  assert.ok(spring[2].jump && !spring[1].jump);
  const fall = hourMarks(dayWindow(Date.UTC(2026, 10, 1, 20), LA), LA);
  assert.equal(fall.length, 25);
  assert.deepEqual(fall.slice(0, 4).map((m) => m.label), ["0", "1", "1", "2"]);
  assert.ok(fall[2].again && !fall[1].again);
  assert.equal(fall.at(-1)!.frac, 24 / 25);
});

test("4am days: before 4am counts for the day before", () => {
  const w = dayWindow(la(3, 30), LA, 4);
  assert.equal(w.start, la(4, 0, 9));
  assert.equal(w.end, la(4));
  assert.equal(dayWindow(la(4), LA, 4).start, la(4));
  const m = hourMarks(dayWindow(la(12), LA, 4), LA);
  assert.equal(m[0].label, "4");
  assert.equal(m.at(-1)!.label, "3");
});

test("time zones: the same instant is a different day elsewhere, and the note says how far", () => {
  const t = la(20); // 8pm Wed in LA is noon Thu in Tokyo
  assert.equal(wallOf(dayWindow(t, TOKYO).start, TOKYO).d, 11);
  assert.equal(wallOf(dayWindow(t, LA).start, LA).d, 10);
  assert.equal(zoneNote(TOKYO, LA, t), "Times in Tokyo (GMT+9), 16 h ahead of here");
  assert.equal(zoneNote(LA, TOKYO, t), "Times in Los Angeles (PDT), 16 h behind here");
  assert.equal(zoneNote("America/Vancouver", LA, t), null); // same clock, no note
  assert.equal(zoneNote(LA, LA, t), null);
  assert.match(zoneNote("Asia/Kolkata", "UTC", t)!, /5 h 30 min ahead/);
  // a block at 9am LA sits at 1am next day in Tokyo: shown in Tokyo's day, not LA's
  const block = b("x", la(9), la(10));
  assert.equal(clip([block], dayWindow(la(9), TOKYO)).length, 1);
  assert.equal(wallOf(dayWindow(la(9), TOKYO).start, TOKYO).d, 11);
});

test("blocks crossing the day boundary are cut, and each day gets its part", () => {
  const sleep = b("sleep", la(1, 0), la(7, 0)); // 1am-7am, days start at 4am
  const today = dayWindow(la(12), LA, 4), before = dayWindow(la(2), LA, 4);
  const [p] = clip([sleep], today);
  assert.deepEqual([p.start, p.end, p.cutStart, p.cutEnd], [la(4), la(7), true, false]);
  const [q] = clip([sleep], before);
  assert.deepEqual([q.start, q.end, q.cutStart, q.cutEnd], [la(1), la(4), false, true]);
  // outside, and a point inside
  assert.equal(clip([b("gone", la(4, 0, 8), la(5, 0, 8))], today).length, 0);
  assert.equal(clip([b("pt", la(9), la(9))], today).length, 1);
  // a block across the 25-hour night is cut at the right instant
  const fallDay = dayWindow(Date.UTC(2026, 10, 1, 7), LA, 4);
  const [r] = clip([b("late", fallDay.end - HOUR, fallDay.end + HOUR)], fallDay);
  assert.equal(r.end, fallDay.end);
  assert.ok(r.cutEnd);
});

test("overlaps go side by side; back-to-back blocks don't; short blocks count as their drawn height", () => {
  const pl = columns(clip([b("a", la(9), la(11)), b("b", la(10), la(12)), b("c", la(10, 30), la(11, 30)), b("d", la(12), la(13))], dayWindow(la(9), LA)));
  const by = Object.fromEntries(pl.map((p) => [p.block.id, p]));
  assert.deepEqual([by.a.col, by.b.col, by.c.col], [0, 1, 2]);
  assert.ok([by.a, by.b, by.c].every((p) => p.cols === 3));
  assert.deepEqual([by.d.col, by.d.cols, by.d.span], [0, 1, 1]); // after the group: its own
  // c ends at 11:30; a is free of column 2? no: a overlaps c, so a spans 1; b overlaps c too
  assert.equal(by.a.span, 1);
  // span: x 9-12, y 9-10, z 10:30-11 -> z in col 1, x col 0; y col 1 ... z can't widen into nothing
  const sp = columns(clip([b("x", la(9), la(12)), b("y", la(9), la(10)), b("z", la(10, 30), la(11)), b("w", la(9, 15), la(9, 45))], dayWindow(la(9), LA)));
  const s = Object.fromEntries(sp.map((p) => [p.block.id, p]));
  assert.equal(s.x.cols, 3);
  assert.equal(s.z.col, 1);
  assert.equal(s.z.span, 2); // nothing in column 2 at 10:30
  assert.equal(s.w.col, 2);
  // back to back
  const bb = columns(clip([b("p", la(9), la(10)), b("q", la(10), la(11))], dayWindow(la(9), LA)));
  assert.ok(bb.every((p) => p.cols === 1));
  // 5-minute blocks drawn 30 minutes tall collide
  const tiny = columns(clip([b("t1", la(9), la(9, 5)), b("t2", la(9, 5), la(9, 10))], dayWindow(la(9), LA)), 30 * MIN);
  assert.deepEqual(tiny.map((p) => [p.col, p.cols]), [[0, 2], [1, 2]]);
});

test("planned vs actual: by ref, by title nearby, several entries for one step, missed and unplanned", () => {
  const plan = [
    b("p/1", la(9), la(9, 30), { title: "Pack", status: "done" }),
    b("p/2", la(9, 30), la(10), { title: "Walk to the bus", status: "done" }),
    b("p/3", la(10), la(10, 15), { title: "Slack", kind: "buffer", status: "todo" }),
    b("p/4", la(10, 15), la(11), { title: "Tickets", status: "todo" }),
    b("p/5", la(11), la(12), { title: "Tour", status: "skipped" }),
    b("p/6", la(15), la(16), { title: "Coffee", status: "todo" }),
  ];
  const actual = [
    b("e1", la(9, 10), la(9, 40), { ref: "p/1" }),
    b("e2", la(9, 40), la(9, 50), { title: "walk to the BUS" }),
    b("e3", la(9, 50), la(10, 5), { title: "Email" }),
    b("e4", la(10, 5), la(10, 20), { ref: "p/2" }),
    b("e5", la(13), la(14), { title: "Pack" }), // same title but 4 h off: not a match
  ];
  const c = compare(plan, actual, la(12, 30));
  assert.deepEqual(c.links.map((l) => [l.plan.id, l.actual.map((a) => a.id)]), [["p/1", ["e1"]], ["p/2", ["e2", "e4"]]]);
  const walk = c.byPlan.get("p/2")!;
  assert.equal(walk.startDelta, 10 * MIN);
  assert.equal(walk.endDelta, 20 * MIN);
  assert.equal(walk.actualMs, 25 * MIN);
  assert.deepEqual(c.missed.map((p) => p.id), ["p/4"]); // not the slack, not the skipped, not the one still ahead
  assert.deepEqual(c.unplanned.map((a) => a.id), ["e3", "e5"]);
  assert.equal(startWords(10 * MIN), "10m late");
  assert.equal(startWords(-75 * MIN), "1h 15m early");
  assert.equal(startWords(MIN), "on time");
  assert.equal(deltaBadge(10 * MIN), "+10m");
  assert.equal(deltaBadge(-90 * MIN), "−1h30");
});

test("weeks: seven days from Monday (or Sunday), the DST week has a 25-hour day", () => {
  const days = weekDays(la(12), LA); // Wed Jun 10
  assert.equal(days.length, 7);
  assert.equal(new Date(days[0].start).toLocaleDateString("en-US", { timeZone: LA, weekday: "short", day: "numeric" }), "8 Mon");
  assert.equal(weekDays(la(12), LA, 0, 0)[0].start, la(0, 0, 7));
  for (let i = 1; i < 7; i++) assert.equal(days[i].start, days[i - 1].end);
  const fall = weekDays(Date.UTC(2026, 10, 3, 20), LA, 4); // the week of Nov 2 (Mon); Sun Nov 1 is in the week before
  assert.deepEqual(fall.map(hours), [24, 24, 24, 24, 24, 24, 24]);
  const fall2 = weekDays(Date.UTC(2026, 9, 28, 20), LA, 0);
  assert.deepEqual(fall2.map(hours), [24, 24, 24, 24, 24, 24, 25]);
});

test("week positions go by the wall clock from the day's start hour", () => {
  const d = dayWindow(la(12), LA, 4);
  assert.equal(wallFrac(la(4), d, LA, 4), 0);
  assert.equal(wallFrac(la(16), d, LA, 4), 0.5);
  assert.equal(wallFrac(la(2, 0, 11), d, LA, 4), 22 / 24);
  assert.equal(wallFrac(d.end, d, LA, 4), 1);
  // spring day: 3am is 3/24 down even though only 2 real hours have passed
  const sp = dayWindow(Date.UTC(2026, 2, 8, 20), LA);
  assert.equal(wallFrac(sp.start + 2 * HOUR, sp, LA), 3 / 24);
});

test("strip window: whole hours around the blocks and now, at least six hours, inside the day", () => {
  const day = dayWindow(la(12), LA, 4);
  const w = stripWindow(day, [b("a", la(9, 20), la(10, 10))], la(10, 30));
  assert.equal(hours(w), 6);
  assert.ok(w.start <= la(9) && w.end >= la(11));
  const wide = stripWindow(day, [b("a", la(6, 20), la(7)), b("z", la(21), la(22, 30))], la(12));
  assert.deepEqual([wide.start, wide.end], [la(6), la(23)]);
  const early = stripWindow(day, [b("a", la(4, 10), la(5))], null);
  assert.equal(early.start, la(4));
  assert.equal(hours(early), 6);
  assert.deepEqual(stripWindow(day, [], null), day);
});

test("HTML: escapes titles, draws every hour, compares, and a static strip has no buttons", () => {
  const plan = [b("s1", la(9), la(10), { title: "Plan <b>" }), b("s2", la(10), la(11), { title: "Gone", status: "todo" })];
  const actual = [b("e1", la(9, 12), la(10), { ref: "s1", title: `<img src=x onerror=alert(1)>`, color: "red;background:url(x)" })];
  const tracks = [{ id: "plan", label: "Planned", role: "plan" as const, blocks: plan }, { id: "did", label: "Did", role: "actual" as const, blocks: actual }];
  const html = calendarHTML({ view: "day", tracks, now: la(12), date: la(12), tz: LA, deviceTz: LA, dayStartHour: 4 });
  assert.ok(!html.includes("<img") && !html.includes("<b>"));
  assert.ok(!html.includes("url(x)"));
  assert.equal(html.match(/class="cal-hlab/g)!.length, 24);
  assert.match(html, /1 of 2 planned started · 1 late · 1 missed/);
  assert.match(html, /class="p-late" data-cal-link="s1"/); // the connector
  assert.match(html, />\+12m</);
  assert.ok(!html.includes("cal-zone"));
  const fall = calendarHTML({ view: "day", blocks: [], now: null, date: Date.UTC(2026, 10, 1, 20), tz: LA, deviceTz: LA });
  assert.equal(fall.match(/class="cal-hlab/g)!.length, 25);
  assert.match(fall, /again/);
  const strip = calendarHTML({ view: "strip", tracks, now: la(12), date: la(12), tz: TOKYO, deviceTz: LA, interactive: false, dayStartHour: 4 });
  assert.ok(!strip.includes("<button"));
  assert.match(strip, /Times in Tokyo/);
  const week = calendarHTML({ view: "week", tracks, now: la(12), date: la(12), tz: LA, deviceTz: LA });
  assert.equal(week.match(/class="cal-wd/g)!.length, 7);
  assert.equal(week.match(/tabindex="0"/g)!.length, 2); // one way in per track
});
