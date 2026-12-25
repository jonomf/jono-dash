# Shared calendar

One day / week / strip view for anything with times: Now (what happened), Backplan (what's
planned), planned vs. done side by side, and Jono Dash tiles. It keeps **no data**: callers hand it
blocks. Framework-free TypeScript + one CSS file; colours and fonts come from the host's theme
tokens only.

```
zone.ts      time-zone helpers (self-contained copy, no imports)
layout.ts    the arithmetic: day/week windows, hour marks, clipping, overlap columns, plan vs. actual
render.ts    calendarHTML(props) -> HTML string (pure, works in node)
mount.ts     mount(el, props) -> { update, destroy }: taps, arrow keys, hover links, scroll to now
calendar.css the look (tokens: --ink --mut --line --panel --soft --accent --accent-2 --good --gold --warn --on-accent --r-sm --f-body)
index.ts     the public API
dash/        Jono Dash glue only (hub records -> tracks, tile strips, the day page). Not part of the component.
```

## Blocks and tracks

```ts
interface CalBlock { id; start; end; title; kind; status; emoji?; color?; ref? }   // ms times
interface Track { id; label; blocks: CalBlock[]; role?: "plan" | "actual" }
```

`Block` from `src/logic/block.ts` fits as is. Pass `blocks` for one column, or `tracks` for
several side by side. With one track of role `"plan"` and one of role `"actual"` the calendar
compares them: an actual block matches the planned block its `ref` names (a Now entry's
`plan` field, `"planId/stepKey"`), or one with the same title starting within 2 hours. Linked
pairs get a connecting line (green on time, red late, dashed blue early), the actual block a
`+12m` badge, planned blocks whose time passed with nothing logged a red dashed edge, and a summary
line ("9 of 12 planned started · 6 on time, 3 late · 4 not planned").

`kind` picks a colour when there's no `color` (task, leg, checklist, buffer, idle have fixed tones;
other kinds get one from their name; override with `kindTone`). `status` styles it: done, running,
todo, doing, paused, skipped, unmarked. `buffer` and `idle` are hatched.

## Props

| prop | default | |
|---|---|---|
| `view` | `"day"` | `"day"` vertical timeline, `"week"` seven columns, `"strip"` a thin bar for tiles |
| `date` | now | any instant in the day / week to show |
| `now` | `Date.now()` | the now-line; `null` for none |
| `tz` | device | IANA zone to show times in; a note says so when its clock differs from the device's |
| `deviceTz` | device | for that note (and tests) |
| `dayStartHour` | 0 | Now's days start at 4 |
| `weekStart` | 1 | Monday |
| `hourHeight` | 64 (88 on touch), week 40 | px per hour |
| `minBlockHeight` | 20 (28 on touch) | short blocks stretch to this when there's room below |
| `height` | `"70vh"` | max height of the scrolling area |
| `interactive` | true | buttons; `false` draws plain marks (e.g. a strip inside a link) |
| `stripHours` | 6 | strip: at least this many hours around the blocks and now, or `"day"` |
| `lateAfter` | 5 min | how far off a start counts as late / early |
| `onSelect(block, {track, link, el})` | | mount only: tap, click, Enter or Space |
| `scrollToNow` | true | mount only |
| `live` | false | mount only: move the now-line every minute |

Time rules: the day view is linear in real time, so a 23- or 25-hour day is shorter or longer and
the repeated hour is labelled "again"; the week view goes by the wall clock (a skipped hour leaves a
gap). Blocks crossing a day's edge are cut and drawn with a dashed edge on that side.

Keyboard: one Tab stop per track (the block on now, else the next); arrows move within a track
(up/down; left/right in a strip) and across tracks (to the linked block if any); Home / End.

## Use

```ts
import { mount } from "./calendar/index.ts";
import "./calendar/calendar.css";
const cal = mount(el, { view: "day", tracks, tz: "America/Los_Angeles", dayStartHour: 4, onSelect: (b) => … });
cal.update({ date: tomorrow });
cal.destroy();
```

For HTML-string tiles: `calendarHTML({ view: "strip", interactive: false, … })`.

React (Backplan), no dependency needed here:

```tsx
function Calendar(props: MountProps) {
  const ref = useRef<HTMLDivElement>(null);
  const cal = useRef<CalendarHandle>();
  useEffect(() => { cal.current = mount(ref.current!, props); return () => cal.current!.destroy(); }, []);
  useEffect(() => { cal.current?.update(props); }, [props]);
  return <div ref={ref} />;
}
```

To share it with Backplan, copy this folder minus `dash/` (or publish it as a package later): it
imports nothing outside itself.

## Tests

`npm test` covers the arithmetic (`tests/calendar.test.ts`): 23/25-hour days, 4am days, zone
shifts and notes, blocks across the boundary, overlap columns, matching. `node
scripts/calendar-shots.ts` (after `npm run build`) screenshots the strips and the day page with
invented data at 390 and 1280 px in every theme, light and dark, into `shots/calendar/`, and checks
taps, arrow keys, touch sizes, page errors and sideways scrolling.
