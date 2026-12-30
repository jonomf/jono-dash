# Jono Dash

Jono's own dashboard: the overview and the door into everything else. A frame plus tiles. Each
project adds a tile: a small "today" view and a link into its full app.

Live at **https://jonomf.github.io/jono-dash/** (once Pages is on, see below).

Tiles today:

| tile | shows | full app |
|---|---|---|
| **Flick** | the phone's Flick widget: habits, media, how you feel and the day so far, Mom, Now, apps; it takes the same swipes | the [Flick page](flick.html) here |
| **Now** | what's on and since when, today's time by group (from 4am), the last few entries | the hub's log sheet |
| **Plan** | the Backplan plan under way: current and next step, progress, anything running late | [Backplan](https://jonomf.github.io/backplan-app/) |
| **Movies** | what's due or ready at the library, the best ones ready to stream | the [Movies page](movies.html) here |
| **Cooking** | the newest recipes to try, the ones you know that have waited longest | the [Cooking page](cooking.html) here |
| **Trips** | the trip under way or next: travel, packing, to-dos | the [Trips page](trips.html) here |
| **Inventory** | where things are, spots to confirm, what's coming | the [Inventory page](inventory.html) here |
| **Books** | what's in progress or on loan, what's up next | the [Books page](books.html) here |
| Garden, Projects | coming | |

Tap the emoji in Now for the day's **timeline** (`day.html#v=timeline`), the same as the phone's day panel: each thing
done with its emoji, people, feelings, one-off events and notes (⋯ opens one). It keeps the last week.

**Shelves** (`day.html#v=shelves`) is the same day as one shelf per activity: its emoji, people, feeling and events stand on
it, the place hangs under it, and the lit part of the board (birch in the light look) is how long it lasted, full at three
hours. The glowing end is now, and the bare board under it is the next planned step.
A movie, show, book or audiobook called by its name stands there as its cover, when it's on the Movies or Books page (nothing
else is asked for it); otherwise, and for games, its title stands in.
People show their picture from Flick, which the phone puts in your hub (Now → Settings → Hub → People's pictures); it's never in
this repo or its site. Photos you share to Now on the phone stand on the shelf of what was on when they were taken: tap one to
open it, get the full one from your Drive, or take it off.

Tap the timeline strip in Now or Plan for the **day page** (`day.html`): what was planned next to
what was done, for a day or a week, in any time zone. It's drawn by the shared calendar component
in `src/calendar/` (see its README), which Backplan can use too.

It's a static web app (Vite + TypeScript, no framework), installable as an app, and works offline
with the last synced data.

## No personal data in here

This repo and its site are public. Nothing personal is in the source, the tests or the build:
everything comes from the Now hub at run time, read with the key saved in your browser (movies,
recipes, trips, things and books are loaded from files you keep, never from here). Tests and
screenshots use invented data only.

CI checks it: set a repo secret **`PERSONAL_TERMS`** (Settings → Secrets and variables → Actions →
*Repository secret*) to a regex of personal words (`name1|name2|street`). Every build then fails if
the built site, a file in the repo or a commit message matches. Without it the check only warns.

## Connect the hub

The same hub as Now and Backplan (see `hub/PROTOCOL.md` in the now-widget repo).

1. Open the dashboard, then **Settings** (the gear).
2. **Hub address**: the hub web app's URL, `https://script.google.com/macros/s/…/exec` (in Now:
   Settings → Hub).
3. **Key**: the same key Now uses.
4. **Test connection**, then **Save**.

The address and key are kept in this browser's localStorage only, never in the URL or anywhere
else. The dashboard reads the hub's log, and writes only what you change on its own pages and what you
answer on the doing ring (below), exactly as Now would. Changes made offline wait in an outbox and are
pushed first at the next sync. It syncs on open, when the window gets focus, and every minute while it's
visible. **Disconnect** removes the address, key, the synced copy and anything still waiting from the
browser.

## Movies

`movies.html`: what to watch next (who for, where it's showing, how long), library DVDs and holds, what's
been seen with notes, lists being worked through. Load your movies file on it once, in a browser that's
connected to the hub: it goes to the hub, and every other connected device gets it. Changes save the same
way, and wait in the browser when the hub can't be reached. The data, and how to refresh where things are
showing: [docs/movies.md](docs/movies.md).

## Cooking

`cooking.html`: recipes you know and recipes you want to try, with ingredients, steps, notes and the days you
cooked them. Search looks in the ingredients too. **Cooked it today** on one you wanted to try moves it to the ones
you know. The data, and loading a recipes file: [docs/cooking.md](docs/cooking.md).

## Trips, Inventory and Books

- `trips.html`: flights and stays with codes to copy, to-dos, and one packing list each way. Ticking a thing that's in
  your inventory moves it to the bag you picked; unticking puts it back.
- `inventory.html`: what you have by role, where each thing is, and when that was last confirmed.
- `books.html`: in progress, loans with due days, up next, series, and what you thought.

They share one kind of hub record and one file to load, once: [docs/things.md](docs/things.md).

## Flick

The phone's five zones, first on the dashboard and as a page of their own (`flick.html`, good as a home-screen icon on
an iPad). Press on a zone and swipe, turn to go into a folder, or click and pick. How it works, what differs from the
phone, and the private file that holds Mom's ring: [docs/flick.md](docs/flick.md).

## The doing ring: "What are you doing?"

The same ring as the phone's (Flick's first ring), so it's one habit on both:

| direction | numpad | answer |
|---|---|---|
| ↑ N | 8 | the planned step: start it, mark it done, or go back to it (also **Enter** or **Space**) |
| ↗ NE → E ↘ SE ↓ S ↙ SW | 9 6 3 2 1 | Now's activity groups, in Now's order (a group of one is the activity itself) |
| ← W | 4 | Nothing right now |
| ↖ NW | 7 | Add a note |

- **Mouse or trackpad:** move into the middle and flick out (no click needed), or press and drag,
  or click a bubble. In a group the first activity is straight on, so one stroke goes through.
- **Keys:** arrows (two together for a diagonal), the number pad as laid out, or the underlined
  first letter. Backspace goes back, Esc closes.
- After an answer, the faces come up for 4 seconds: optional, flick one or press 1 (awful) to 5
  (great). Esc skips.
- What it writes is what Now writes for the same tap: a new entry (which ends what's on), the
  plan's step marked doing / done / paused by the plan's rules ("Done" finishes it, starting the
  next step finishes the one before, switching to anything else pauses it), feelings and notes as
  moments. Device id `jd-…`; the newest version of each record wins everywhere.
- In the dashboard: the **Doing?** button or the **N** key. In the laptop app: the global
  shortcut (below). `ring.html` is the ring by itself, in any browser.

## The laptop app (Bazzite / Linux)

A small Tauri app around this same web app, adding a global shortcut for the ring, a tray icon,
and (optionally) starting with the computer. Closing the dashboard window keeps it in the tray.

**Install**

1. Get the AppImage: GitHub → **Actions** → *laptop app (AppImage)* → the latest run on your
   branch → **Artifacts** → `jono-dash-appimage` (a zip with the `.AppImage` in it).
2. Unzip it into `~/Applications/`, rename it `jono-dash.AppImage` (a name without spaces makes
   the shortcut command simpler), and make it runnable:
   `chmod +x ~/Applications/jono-dash.AppImage` (or right-click → Properties → Permissions →
   *Is executable*). Gear Lever, if installed, can also take it and add it to the app launcher.
3. Start it. The dashboard opens; open **Settings** and connect the hub (the app keeps its own
   copy: it doesn't share the browser's). The tray icon (left click) also opens the ring.

**The shortcut.** Default **Super+N** (change it in Settings → Laptop app; *Record* takes the
next keys you press). Then check it: press it with the dashboard closed. On **KDE Plasma under
Wayland** (Bazzite's default) an app can't grab a global key by itself: the app's shortcut then
only fires while an X11 window has the focus. The reliable way there:

1. KDE **System Settings → Keyboard → Shortcuts → Add New → Command or Script**.
2. Command: the line shown in Settings → Laptop app, e.g. `/home/<you>/Applications/jono-dash.AppImage --ring`.
3. Give it the key (Meta+N). If KDE says Meta+N is taken, pick another (Meta+Alt+N), or free it.
4. Optional: in Settings set the app's own shortcut to something unused (or leave it; KDE gets the
   key first).

`--ring` hands the ask to the running app over a socket and exits at once; if the app isn't
running it starts and shows the ring.

**Where the ring appears (Wayland).** Wayland doesn't let apps place their own windows, so to have
the ring open under the pointer and on top, add a KWin rule: System Settings → **Window
Management → Window Rules → Add New**: *Window title* **Exact match** `What are you doing?`, then
add properties *Placement* → **Force** → *Under mouse*; *Keep above other windows* → **Force** →
Yes; *Skip taskbar* and *Skip switcher* → Force → Yes; *Focus stealing prevention* → **Force** →
None (so it takes the keyboard at once). Without the rule it opens where KWin puts new windows,
and still works with the mouse.

**Start with the computer:** Settings → Laptop app → *Start with the computer*. It writes
`~/.config/autostart/jono-dash.desktop` (starts hidden, in the tray). If the AppImage moves,
turn it off and on again.

**Develop the app:** `npm run tauri dev` (needs Rust and the WebKitGTK dev libraries: see
`.github/workflows/desktop.yml`), `cd src-tauri && cargo test`.

## Install it as a web app

**Bazzite / Linux desktop (Chrome, Brave or Chromium, including from Flathub):** open the site, then
the browser menu → *Cast, save and share* → **Install page as app…** (Chrome), or the install icon
at the right of the address bar. Brave: menu → *Install Jono Dash*. It gets its own window and an
entry in the KDE app launcher; pin it to the task bar from there. Firefox doesn't install web apps.

**Android (Chrome):** open the site, menu (⋮) → **Add to Home screen** → *Install*. It opens
full-screen like an app.

Offline it shows what was last synced, with its age in the header. Only the app's own files are
cached by the service worker; hub data is never cached there (it lives in localStorage).

## Add a tile

1. Write `src/tiles/<name>.ts` exporting a `Tile`:

   ```ts
   import { esc, type Tile } from "./registry.ts";
   export const gamesTile: Tile = {
     id: "games",                  // short lowercase, unique
     title: "Games",
     blurb: "What you're playing",
     size: "normal",               // "small", "normal" or "wide"
     link: () => ({ href: "https://…", label: "Open Games" }),
     today: (ctx) => `<p>${esc("…")}</p>`,   // ctx: records, now, tz, connected, lastSync
   };
   ```

2. Import it in `src/tiles/index.ts` and add it to the list. That's all.

A full page of its own (like `movies.html` or `cooking.html`) goes in `vite.config.ts`'s inputs and starts from `src/frame.ts`.

Rules: escape anything that comes from the hub with `esc`; colours and fonts only through the
theme tokens (`src/styles/themes.css`); anything with times hands them out as blocks
`{ id, start, end, title, kind, status }` (`src/logic/block.ts`), the shape a shared calendar
component will take later.

## Themes

Fog, Panel and Canopy, each light and dark. Pick in the
header; the choice is remembered per browser. A theme is tokens only, in `src/styles/themes.css`.

## Develop

```sh
npm ci
npm run dev          # local server
npm test             # pure logic: merging, today's totals, plans, tiles, the doing ring and its hub writes
npm run typecheck
npm run build        # dist/, with sw.js listing the app shell
node scripts/shots.ts   # screenshots at 390 and 1280 px, every theme, light and dark, with a pretend hub;
                        # the ring over the dashboard and in its 460 px window, with a flick, a face, a note
                        # and Enter checked against the pretend hub
```

`node scripts/flick-shots.ts` does the same for Flick: swipes with a mouse and a finger, clicks and keys, and what they
write to a pretend hub and a pretend sheet.

`scripts/shots.ts` needs a Chrome or Chromium (`CHROME=/path/to/chrome`). `scripts/icons.ts`
redraws the PNG icons from `public/icons/icon.svg`.

## Deploy

Every push to `main` runs the tests, builds and deploys to GitHub Pages. Every push (any branch)
also builds the laptop app's AppImage as a workflow artifact (`desktop.yml`); nothing is released. One-time setup: repo
**Settings → Pages → Build and deployment → Source: GitHub Actions**.
