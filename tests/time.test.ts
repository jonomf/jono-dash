import assert from "node:assert/strict";
import { test } from "node:test";
import { dayStart, dur, HOUR, instantOfWall, nextDayStart, wallOf } from "../src/time.ts";
import { LA, TOKYO } from "./fixtures.ts";

test("instantOfWall round-trips in several zones", () => {
  for (const tz of [LA, TOKYO, "UTC", "Europe/London", "Asia/Kolkata"]) {
    const t = instantOfWall(2026, 11, 3, 9, 30, tz);
    const w = wallOf(t, tz);
    assert.deepEqual([w.y, w.m, w.d, w.h, w.mi], [2026, 11, 3, 9, 30], tz);
  }
});

test("a time skipped by the DST jump lands after it; a repeated one gives the first", () => {
  // Los Angeles: 2026-03-08 2:30 doesn't exist (2:00 → 3:00)
  assert.equal(instantOfWall(2026, 3, 8, 2, 30, LA), Date.UTC(2026, 2, 8, 10, 30));
  // 2026-11-01 1:30 happens twice; the first is PDT (UTC-7)
  assert.equal(instantOfWall(2026, 11, 1, 1, 30, LA), Date.UTC(2026, 10, 1, 8, 30));
});

test("the day starts at 4am: before 4am still counts as yesterday", () => {
  const at = (h: number) => Date.UTC(2026, 5, 10, h + 7); // LA wall hour on June 10
  assert.equal(dayStart(at(10), LA), at(4));
  assert.equal(dayStart(at(4), LA), at(4));
  assert.equal(dayStart(at(3), LA), at(4) - 24 * HOUR);
  assert.equal(dayStart(at(23), LA), at(4));
});

test("the same instant is a different day in another zone", () => {
  const t = Date.UTC(2026, 5, 10, 18, 0); // 11am in LA, 3am next day in Tokyo
  assert.equal(dayStart(t, LA), Date.UTC(2026, 5, 10, 11, 0));
  assert.equal(dayStart(t, TOKYO), Date.UTC(2026, 5, 9, 19, 0)); // June 10, 4am Tokyo
});

test("days around DST are 23 and 25 hours long", () => {
  // the clocks change at 2am, inside the day that started at 4am the day before
  const spring = dayStart(Date.UTC(2026, 2, 7, 20), LA);
  assert.equal(nextDayStart(spring, LA) - spring, 23 * HOUR);
  const fall = dayStart(Date.UTC(2026, 9, 31, 20), LA);
  assert.equal(nextDayStart(fall, LA) - fall, 25 * HOUR);
});

test("dur", () => {
  assert.equal(dur(0), "0m");
  assert.equal(dur(59 * 60_000), "59m");
  assert.equal(dur(65 * 60_000), "1h 05m");
});
