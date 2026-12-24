// Shared calendar component: day timeline, week, and a compact strip. No data of its own: callers
// pass blocks {id, start, end, title, kind, status} (and optional tracks to compare planned with
// actual). Framework-free. Import "./calendar.css" once on the page. See README.md.
export { mount, type CalendarHandle, type MountProps, type SelectInfo } from "./mount.ts";
export { calendarHTML, compareSummary, toneOf, type CalendarProps, type Tone } from "./render.ts";
export {
  clip, columns, compare, dayWindow, deltaBadge, hourMarks, startWords, stripWindow, wallFrac, weekDays, zoneNote,
  type CalBlock, type Comparison, type HourMark, type Link, type Piece, type Placed, type Track, type Win,
} from "./layout.ts";
export { addDays, dayStartAt, deviceZone, validZone } from "./zone.ts";
