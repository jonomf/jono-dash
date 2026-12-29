# Flick on the web

The phone widget's zones and rings ([flick-widget](https://github.com/jonomf/flick-widget)), with the same movements and
the same data. Nothing personal is in this repo. **Never commit a Flick file.**

| code | what |
|---|---|
| `src/logic/stroke.ts` | how a stroke is read; the same rules as the phone's `Recognizer.kt` |
| `src/logic/flick.ts` | what the zones show, the wheels, and the records that are written; pure |
| `src/hub/mom.ts` | the client for Mom's sheet |
| `src/flick/view.ts` | drawing and input |

## Input

- Press on a zone and swipe. A sharp turn goes into a folder; straight on goes through it. Holding still for half a
  second opens a folder, and from then on the item under the pointer counts.
- Click a zone to open its ring and pick. The middle of Now's ring has who, where, which one, and what else;
  the middle of the feelings ring opens the day.
- Keys: Tab to a zone and Enter, then arrows, number pad or first letters. Backspace goes back, Esc closes.
- After anything that goes to the hub there's an Undo for 8 seconds.

## Where it goes

- **Now and feelings:** the hub, with the records Now itself writes. The phone gets them at its next sync.
- **Mom:** straight to her sheet. The address with its key is kept in this browser only, and is asked for in
  Flick settings on each device.
- **Habits, apps and Mom's ring:** `doc` records in the hub, collection `flick`, so every connected browser has them:
  `apps` and `habits` (`text`, one line each), `mom` (`MomSetup`), `habit-<key>` (`day`, the day it was ticked; a day
  starts at 4am).

## What differs from the phone

- A browser can't see or control what another app plays. The media tiles open the web players.
- A browser can't see Duolingo's or Boreen's state. Habits are ticked by hand, and the phone doesn't get the ticks.
- The apps ring is a list of web addresses, edited in Flick settings.
- Wheels changed in Flick on the phone aren't carried over.
- "Just me" is kept in the browser it was said in; Now doesn't sync it either.

## The Flick file

A things file (`docs/things.md`) with the collection `flick`. Loaded once in Flick settings, it goes to the hub.

```json
{ "kind": "jono-things", "at": "2026-01-01T00:00:00Z", "docs": { "flick": {
  "mom": { "title": "Mom", "line": "<field shown under her state>", "pill": "<field behind the camera>", "ring": [
    { "at": 0, "label": "Example", "glyph": "⭐", "field": "example", "ask": "one", "options": [["a", "A"], ["b", "B"]] },
    { "at": 7, "label": "More", "glyph": "⋯", "ring": [{ "at": 0, "label": "Done", "glyph": "✓", "field": "done", "toggle": true }] }
  ] },
  "habits": { "text": "🦉 Duolingo https://www.duolingo.com/learn" } } } }
```

`at` is the direction, clockwise from 0 = up. The fields are `MomItem` in `src/logic/flick.ts`.
