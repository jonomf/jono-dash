# Movies: the data, and refreshing it

Nothing personal is in this repo. The list, the notes and where things are showing live in the hub's log and in
the browser's copy of it. **Never commit a movies file or anything pulled for one.**

## In the hub

Two kinds of record (rules for `id`, `v` and `dev` are in `hub/PROTOCOL.md` in the now-widget repo). Other devices
skip kinds they don't know.

- `movies`, id `jonodash:movies:<set>:<i>`: one piece of a packed set. `set` is `list` or `facts`; `i` of `n` pieces;
  `at` when it was packed (pieces with different `at` don't belong together); `z` a slice of the base64 of the gzipped
  JSON (a hub cell holds 50,000 characters).
- `movie`, id `jonodash:movie:<key>`: the changes to one movie, whole each time, in `c`. They go on top of the list.
  `c.st` is `want`, `seen` or `gone`. The key `_prefs` holds `{on: [services]}`.

A movie on a ranked list has its place in `nth: {<list>: <number>}`; the page shows that list in order.

Shapes (`MovieList`, `Facts`, `MovieFields`) are in `src/logic/movies.ts`.

## In Obsidian

Now on the phone keeps these in step with the two movie notes in the vault, both ways (its README, "Movies, both ways"; the
rules are in now-widget's `core/MovieNotes.kt`). Nothing here has to do anything for it: what's changed in the notes comes in as
`movie` records like any other device's, and it reads the ones made here. A movie that came from a note can have `src`, the
note's name, in `c`.

## The movies file

`{kind: "jono-movies", list, facts?, changes?}`, loaded on the Movies page. Loading another one replaces the list and
the facts; changes made on the page stay on top.

## Refreshing where things are showing

Pages can't ask these sites themselves, so the pulls run in a browser with each site open (JavaScript in the page).
Rows are numbered in the order of the list's movies. Go gently: two or three requests at a time, with a pause.

1. **JustWatch** (open justwatch.com): POST `https://apis.justwatch.com/graphql`, `popularTitles(country, filter: {searchQuery},
   first: 8)` with `objectType`, `content {title originalReleaseYear runtime fullPath posterUrl genres{shortName} credits{role name}
   scoring{imdbScore tomatoMeter}}` and `offers(country, platform: WEB) {monetizationType retailPriceValue standardWebURL
   package{clearName technicalName}}`. Take the best title match within two years. Skip `FAST` and `CINEMA` offers. Map
   `technicalName` to the ids in `SERVICES` (netflixbasicwithads → netflix, epix → mgm, amazonprimevideowithads → prime,
   amazonimdbtv → primefree, vudufree → fandango…). `jw.json` row: `[title, year, runtime, "genres,by,comma", imdb, tomato,
   "directors", "cast", {service: url}, cheapest rent, where, path, id]`. Leave the synopses out. `posters.json`: `{id: "number/slug"}`
   from `posterUrl`.
2. **The library** (a BiblioCommons catalog; open its site): GET `https://gateway.bibliocommons.com/v2/libraries/<library>/bibs/search?query=TITLE&searchType=smart&f_FORMAT=DVD%7CBLURAY&limit=12`.
   `lib.json` row: a list of `[id, title, subtitle, format, publicationDate, groupKey, holdable, available, total, held]`.
3. `python3 tools/movies_build.py LIST.json WORKDIR OUT.json YYYY-MM-DD` (`-v` lists what it skipped). It uses the director to
   tell remakes apart; a right one can be allowed with `libok: [ids]` or `aka: [titles]` on the movie.
4. Load OUT.json on the Movies page. Movies added on the page are only in `movie` records: add them to the list first
   if they should get facts.
