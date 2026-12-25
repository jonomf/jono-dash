# Cooking: the data

Nothing personal is in this repo. Recipes live in the hub's log and in the browser's copy of it. **Never commit a
recipes file.**

## In the hub

One kind of record (rules for `id`, `v` and `dev` are in `hub/PROTOCOL.md` in the now-widget repo). Other devices skip
kinds they don't know.

- `recipe`, id `jonodash:recipe:<key>`: one recipe, whole each time, in `c` (`RecipeFields` in `src/logic/recipes.ts`).
  `c.st` is `know`, `try` or `gone`. `c.cooked` is the days it was cooked. `c.ing` and `c.steps` are plain text, one per
  line; a line ending in `:` is a heading.

## The recipes file

`{kind: "jono-recipes", recipes: {<key>: {t, st, url, from, mins, serves, ing, steps, note, fav, cooked, src, vault, added, at}}}`,
loaded at the bottom of the Cooking page. Only `t` and `st` are needed; keys are lowercase words with dashes. It adds to
what's there. A recipe that's already in the hub is only replaced when the file's `at` (an ISO time) is newer.

`src` and `vault` name the Obsidian note a recipe came from, for the link back to it.
