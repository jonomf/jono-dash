// Tile: Cooking. The newest recipes to try, and the ones you know that have waited longest.
import { dayKey } from "../logic/movies.ts";
import { known, last, recipes, site, toTry, waiting, type Recipe } from "../logic/recipes.ts";
import { sinceDay } from "../cooking/words.ts";
import { esc, type Tile, type TileContext } from "./registry.ts";

const li = (r: Recipe, b: string) => `<li><span class="what">${esc(r.t)}</span><span class="len">${esc(b)}</span></li>`;

export const cookingTile: Tile = {
  id: "cooking",
  title: "Cooking",
  blurb: "Recipes you know and want to try",
  size: "wide",
  link: () => ({ href: "./cooking.html", label: "Open Cooking" }),
  today: (ctx: TileContext) => {
    const all = recipes(ctx.records), know = known(all), want = toTry(all), today = dayKey(new Date(ctx.now));
    if (!all.length) return `<p class="muted">Add a recipe on the Cooking page and it shows up here.</p>`;
    const again = waiting(all);
    const left = again.length ? again : know;
    return `<p class="muted">${know.length} you know, ${want.length} to try</p><div class="duo">
      ${want.length ? `<div><h3>Want to try</h3><ul class="list two-col">${want.slice(0, 4).map((r) => li(r, r.from || site(r.url))).join("")}</ul></div>` : ""}
      ${left.length ? `<div><h3>${again.length ? "Longest since you made it" : "You know"}</h3><ul class="list two-col">${left.slice(0, 4).map((r) => li(r, last(r) ? sinceDay(last(r), today) : r.from || site(r.url))).join("")}</ul></div>` : ""}</div>`;
  },
};
