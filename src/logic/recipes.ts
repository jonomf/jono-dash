// Cooking: pure logic (no DOM, no fetch). Each recipe is one `recipe` record, whole each time.
// Storage and the recipes file: docs/cooking.md. Nothing personal in here: it all comes from the data.
import type { Rec, RecipeRec, Records } from "../hub/records.ts";
import { keyFor } from "./movies.ts";

export type RecipeStatus = "know" | "try" | "gone";
export interface RecipeFields {
  t: string; st: RecipeStatus;
  /** where it's from: a link, and a person, book or site */
  url?: string; from?: string;
  /** minutes from start to plate */
  mins?: number; serves?: string;
  /** one per line; a line ending in ":" is a heading */
  ing?: string; steps?: string; note?: string;
  fav?: number;
  /** days it was cooked, YYYY-MM-DD, oldest first */
  cooked?: string[];
  /** the Obsidian note it came from, and its vault */
  src?: string; vault?: string;
  /** when it was added, and last changed here (ISO) */
  added?: string; at?: string;
}
export interface Recipe extends RecipeFields { k: string; cooked: string[] }

export const recipeId = (key: string) => `jonodash:recipe:${key}`;
/** Longest text in one box: three of them have to fit a hub cell (50,000 characters). */
export const MAX_TEXT = 12_000;

const str = (x: unknown) => (typeof x === "string" ? x : "");
const DAY = /^\d{4}-\d\d-\d\d$/;
/** Only what a recipe can hold, in the right types: a record or a file can carry anything. */
export function clean(c: Record<string, unknown>): RecipeFields {
  const out: RecipeFields = { t: str(c.t).trim().slice(0, 200) || "Untitled", st: c.st === "know" || c.st === "gone" ? c.st : "try" };
  for (const f of ["from", "serves", "src", "vault", "added", "at"] as const) if (str(c[f]).trim()) out[f] = str(c[f]).trim().slice(0, 300);
  for (const f of ["ing", "steps", "note"] as const) if (str(c[f]).trim()) out[f] = str(c[f]).trim().slice(0, MAX_TEXT);
  if (link(str(c.url))) out.url = link(str(c.url));
  if (typeof c.mins === "number" && c.mins > 0 && c.mins < 10_000) out.mins = Math.round(c.mins);
  if (c.fav) out.fav = 1;
  if (Array.isArray(c.cooked)) out.cooked = [...new Set(c.cooked.filter((d): d is string => typeof d === "string" && DAY.test(d)))].sort().slice(-200);
  return out;
}
/** A web address as typed ("example.com/pie" too), or "" when it isn't one. */
export function link(s: string): string {
  const t = s.trim();
  if (!t || /\s/.test(t)) return "";
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") && !u.username ? u.href.slice(0, 2000) : "";
  } catch { return ""; }
}
export const site = (url?: string) => { try { return url ? new URL(url).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };

export function recipes(records: Records): Recipe[] {
  const pre = recipeId(""), out: Recipe[] = [];
  for (const r of Object.values(records) as Rec[]) {
    if (r.k !== "recipe" || r.del || !r.id.startsWith(pre)) continue;
    const c = clean((r as RecipeRec).c);
    if (c.st !== "gone") out.push({ ...c, k: r.id.slice(pre.length), cooked: c.cooked ?? [] });
  }
  return out;
}
export const last = (r: Recipe) => r.cooked.at(-1) ?? "";
/** Ones you know: favorites first, then by name. */
export const known = (all: Recipe[]) => all.filter((r) => r.st === "know").sort((a, b) => (b.fav ?? 0) - (a.fav ?? 0) || a.t.localeCompare(b.t));
/** Ones to try: newest added first. */
export const toTry = (all: Recipe[]) => all.filter((r) => r.st === "try").sort((a, b) => str(b.added).localeCompare(str(a.added)) || a.t.localeCompare(b.t));
/** Ones you know that have waited longest since they were cooked; never logged comes last. */
export const waiting = (all: Recipe[]) => all.filter((r) => r.st === "know" && last(r)).sort((a, b) => last(a).localeCompare(last(b)));
/** Every word has to be somewhere in the recipe, so "feta tomato" finds what uses both. */
export function matches(r: Recipe, q: string): boolean {
  const text = [r.t, r.from, site(r.url), r.ing, r.note].join(" ").toLowerCase();
  return q.toLowerCase().split(/[\s,]+/).filter(Boolean).every((w) => text.includes(w));
}
export interface Line { text: string; head: boolean }
export const lines = (s?: string): Line[] => (s ?? "").split("\n").map((l) => l.trim().replace(/^([-*•]|\d{1,2}[.)])\s+/, "")).filter(Boolean)
  .map((l) => (l.endsWith(":") ? { text: l.slice(0, -1), head: true } : { text: l, head: false }));
/** Cooking it logs the day, and a recipe you wanted to try becomes one you know. */
export const cook = (r: Recipe, day: string): Partial<RecipeFields> => ({ st: "know", cooked: [...new Set([...r.cooked, day])].sort() });
/** A key no other recipe is using. */
export function freeKey(t: string, all: Recipe[]): string {
  const base = keyFor(t, null).replace(/^movie$/, "recipe"), used = new Set(all.map((r) => r.k));
  for (let i = 1; ; i++) { const k = i === 1 ? base : `${base}-${i}`; if (!used.has(k)) return k; }
}

// ---------------------------------------------------------------- the file recipes are loaded from
export interface RecipesFile { kind: "jono-recipes"; recipes: Record<string, Record<string, unknown>> }
export function readRecipes(text: string): RecipesFile {
  let f: any;
  try { f = JSON.parse(text); } catch { throw new Error("That file isn't a recipes file."); }
  if (f?.kind !== "jono-recipes" || !f.recipes || typeof f.recipes !== "object" || Array.isArray(f.recipes)) throw new Error("That file isn't a recipes file.");
  return f;
}
/** The records to save for a file. A recipe changed here since the file was made stays as it is, and so does one taken off. */
export function recipeRecords(f: RecipesFile, records: Records): { k: "recipe"; id: string; c: RecipeFields }[] {
  const out: { k: "recipe"; id: string; c: RecipeFields }[] = [];
  for (const [key, raw] of Object.entries(f.recipes)) {
    if (!/^[a-z0-9-]{1,100}$/.test(key) || !raw || typeof raw !== "object") continue;
    const had = records[recipeId(key)] as RecipeRec | undefined, c = clean(raw);
    if (!had || had.del || str(c.at) > str(had.c.at)) out.push({ k: "recipe", id: recipeId(key), c });
  }
  return out;
}
