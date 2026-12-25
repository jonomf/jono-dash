# Jono Dash

Jono's own dashboard: the overview and the door into everything else. A frame plus tiles. Each
project adds a tile: a small "today" view and a link into its full app.

Live at **https://jonomf.github.io/jono-dash/** (once Pages is on, see below).

Tiles today:

| tile | shows | full app |
|---|---|---|
| **Now** | what's on and since when, today's time by group (from 4am), the last few entries | the hub's log sheet |
| **Plan** | the Backplan plan under way: current and next step, progress, anything running late | [Backplan](https://jonomf.github.io/backplan-app/) |
| **Movies** | what's due or ready at the library, the best ones ready to stream | the [Movies page](movies.html) here |
| Garden, Library, Projects | coming | |

Tap the timeline strip in Now or Plan for the **day page** (`day.html`): what was planned next to
what was done, for a day or a week, in any time zone. It's drawn by the shared calendar component
in `src/calendar/` (see its README), which Backplan can use too.

It's a static web app (Vite + TypeScript, no framework), installable as an app, and works offline
with the last synced data.

## No personal data in here

This repo and its site are public. Nothing personal is in the source, the tests or the build:
everything comes from the Now hub at run time, read with the key saved in your browser (movies are
loaded once from a file you keep, never from here). Tests and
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
else. The dashboard reads the hub's log, and writes only its own movie records to it. It syncs on open, when the
window gets focus, and every minute while it's visible. **Disconnect** removes the address, key
and the synced copy from the browser.

## Movies

`movies.html`: what to watch next (who for, where it's showing, how long), library DVDs and holds, what's
been seen with notes, lists being worked through. Load your movies file on it once, in a browser that's
connected to the hub: it goes to the hub, and every other connected device gets it. Changes save the same
way, and wait in the browser when the hub can't be reached. The data, and how to refresh where things are
showing: [docs/movies.md](docs/movies.md).

## Install it as an app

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

A full page of its own (like `movies.html`) goes in `vite.config.ts`'s inputs and starts from `src/frame.ts`.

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
npm test             # pure logic: merging, today's totals across 4am and time zones, plans, tiles
npm run typecheck
npm run build        # dist/, with sw.js listing the app shell
node scripts/shots.ts   # screenshots at 390 and 1280 px, every theme, light and dark, with a pretend hub
```

`scripts/shots.ts` needs a Chrome or Chromium (`CHROME=/path/to/chrome`). `scripts/icons.ts`
redraws the PNG icons from `public/icons/icon.svg`.

## Deploy

Every push to `main` runs the tests, builds and deploys to GitHub Pages. One-time setup: repo
**Settings → Pages → Build and deployment → Source: GitHub Actions**.
