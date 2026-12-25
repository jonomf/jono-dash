// The tiles on the dashboard, in order. Adding a tile: write src/tiles/<name>.ts exporting a Tile,
// import it here and add it to the list. That's all.
import { cookingTile } from "./cooking.ts";
import { gardenTile, libraryTile, projectsTile } from "./coming.ts";
import { moviesTile } from "./movies.ts";
import { nowTile } from "./now.ts";
import { planTile } from "./plan.ts";
import { defineTiles } from "./registry.ts";

export const TILES = defineTiles([nowTile, planTile, moviesTile, cookingTile, gardenTile, libraryTile, projectsTile]);
