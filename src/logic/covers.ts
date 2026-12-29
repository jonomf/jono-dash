// The cover that stands on a shelf: a movie's poster or a book's cover, when an entry is called by its
// name ("Star Quest" on Watch) and it's on the Movies or Books page. Nothing is looked up anywhere: only
// what those pages already know. A wrong cover is worse than none, so two that fit give the title alone. Pure.
import type { Book } from "./books.ts";
import type { Movie } from "./movies.ts";
import type { Row, Thing } from "./story.ts";

export type Kind = "game" | "watch" | "read" | "listen";
/** `src`: the picture; null: the title stands in for it. */
export interface Cover { title: string; kind: Kind; src: string | null }
export interface Shelf { movies: Pick<Movie, "t" | "y" | "on" | "f">[]; books: Pick<Book, "t" | "st" | "cov">[] }

const STARTS: [Kind, string[]][] = [["game", ["game", "gaming"]], ["watch", ["watch", "movie", "film", "tv"]], ["read", ["read", "book"]], ["listen", ["listen", "music", "podcast", "audiobook"]]];
/** What sort of thing an activity's titles name, by its own name, as Now asks for them (FreeWrite.ask). */
export function kindOf(act: string): Kind | null {
  const words = act.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return STARTS.find(([, starts]) => words.some((w) => starts.some((s) => w.startsWith(s))))?.[0] ?? null;
}

const flat = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^(the|a|an) (?=.)/, "");
/** "Star Quest (1999)" → its name and year; "Star Quest S2E3" → its name. */
export function readTitle(s: string): { name: string; year: number | null } {
  const y = /\((\d{4})\)\s*$/.exec(s);
  const bare = (y ? s.slice(0, y.index) : s).replace(/[\s,:·-]+(s\d{1,2}(\s*e\d{1,3})?|season\s*\d+.*|ep(isode)?\.?\s*\d+.*)$/i, "");
  return { name: flat(bare), year: y ? Number(y[1]) : null };
}
/** The only one of `xs`, or none. */
const only = <T>(xs: T[]): T | null => (xs.length === 1 ? xs[0] : null);

function movie(shelf: Shelf, title: string, day: string) {
  const { name, year } = readTitle(title);
  if (!name) return null;
  const hits = shelf.movies.filter((m) => flat(m.t) === name && (year === null || m.y === year));
  return only(hits) ?? only(hits.filter((m) => m.on === day));
}
function book(shelf: Shelf, title: string) {
  const { name } = readTitle(title);
  if (!name) return null;
  const hits = shelf.books.filter((b) => flat(b.t) === name || (b.t.includes(":") && flat(b.t.split(":")[0]) === name));
  return only(hits) ?? only(hits.filter((b) => b.st === "reading"));
}
export const posterUrl = (p: string | undefined) => (p && /^[\w/.-]+$/.test(p) && !p.includes("..") ? `https://images.justwatch.com/poster/${p.replace("/", "/s332/")}.jpg` : null);
export const bookUrl = (cov: number | undefined) => (Number(cov) > 0 ? `https://covers.openlibrary.org/b/id/${Number(cov)}-M.jpg` : null);

/** `day`: the row's day, YYYY-MM-DD, which tells two movies with one name apart. */
export function coverOf(row: Pick<Row, "name" | "acts">, shelf: Shelf, day: string): Cover | null {
  const main: Thing | undefined = row.acts[0];
  if (!main || !row.name || row.name === main.name) return null;
  const kinds = row.acts.map((a) => kindOf(a.name));
  for (const kind of kinds) {
    if (kind === "watch") { const m = movie(shelf, row.name, day); if (m) return { title: m.t, kind, src: posterUrl(m.f.p) }; }
    if (kind === "read" || kind === "listen") { const b = book(shelf, row.name); if (b) return { title: b.t, kind, src: bookUrl(b.cov) }; }
  }
  // not on a page: the title alone, when it's surely the name of the thing and not of the main activity ("Fixing the lamp" + Listen)
  const kind = kinds[0] ?? kinds.find((k) => k === "watch" || k === "game");
  return kind ? { title: row.name, kind, src: null } : null;
}
