# Trips, Inventory and Books: the data

Nothing personal is in this repo. The data lives in the hub's log and in the browser's copy of it. **Never commit a
things file.**

## In the hub

One kind of record (rules for `id`, `v` and `dev` are in `hub/PROTOCOL.md` in the now-widget repo). Other devices skip
kinds they don't know.

- `doc`, id `jonodash:doc:<collection>/<id>`, with the document's fields in `c`. A removed one has `x: true` and stays removed.
- Parts that several devices change at once are records of their own, `jonodash:doc:<collection>/<id>/<part>/<key>`:
  a trip's `legs`, `todo`, `pack` and `sets`, and the usual list's `items` and `sets` (`PARTS` in `src/logic/docs.ts`). So a tick
  on the phone and a tick on the laptop never overwrite each other.

| collection | one document is | fields |
|---|---|---|
| `inventory` | a thing | `Thing` in `src/logic/inventory.ts` |
| `places` | a place, kept after it empties; its id is its name in lowercase | `name` |
| `trips` | a trip | `Trip`, `Leg`, `Todo`, `Line` in `src/logic/trips.ts` |
| `packing` | `usual`: the packing list every trip starts from | `Usual` in `src/logic/trips.ts` |
| `books` | a book | `Book` in `src/logic/books.ts` |
| `prefs` | `obsidian`: the vault that note links open | `vault` |

Travel times are local to the airport they're at (`YYYY-MM-DDTHH:MM`). Add an airport's time zone to `ZONES` in
`src/logic/trips.ts` when it's missing.

## The things file

`{kind: "jono-things", at: <ISO time>, docs: {inventory, places, trips, packing, books, prefs}}`, each `{<id>: {…}}` with parts
inside their document. Load it at the bottom of any of the three pages. It adds what's missing and replaces only what was last
changed before `at`; removed things stay removed.

## Covers

Adding a book asks Open Library for its cover, by title and author. Without an answer the title stands in for it.
