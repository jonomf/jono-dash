// Books: pure logic. One document per book: what you're reading, borrowed, finished and want.
import type { Records } from "../hub/records.ts";
import { docs } from "./docs.ts";

export type BookStatus = "" | "want" | "hold" | "reading" | "read" | "dnf";
export interface Book {
  k: string; t: string; a?: string; y?: string; st: BookStatus;
  /** where it is: Kindle, Audible, Libby, or a paper copy */
  src?: string;
  r?: number; note?: string;
  /** a loan's due day; empty once it's back */
  due?: string;
  /** series and place in it */
  ser?: string; n?: number;
  /** when it was finished, and added */
  on?: string; added?: string;
  /** Open Library's cover number */
  cov?: number; url?: string;
}
export const STAT: [BookStatus, string][] = [["want", "Want"], ["hold", "On hold"], ["reading", "Reading"], ["read", "Finished"], ["dnf", "Didn’t finish"]];
export const SRC: Record<string, string> = { kindle: "Kindle", audible: "Audible", libby: "Libby", print: "Paper" };
export function books(records: Records): Book[] {
  return Object.entries(docs(records, "books")).map(([k, d]) => ({ ...d, k, t: String(d.t || "Untitled"), st: STAT.some(([s]) => s === d.st) ? d.st : "" }) as Book).filter((b) => (b as { x?: boolean }).x !== true);
}
export const surname = (a?: string) => (a ?? "").trim().split(/\s+/).at(-1) ?? "";
export const byAuthor = (a: Book, b: Book) => surname(a.a).localeCompare(surname(b.a)) || (a.ser ?? "").localeCompare(b.ser ?? "") || (a.n ?? 0) - (b.n ?? 0) || a.t.localeCompare(b.t);
export const loans = (all: Book[]) => all.filter((b) => b.due).sort((a, b) => a.due!.localeCompare(b.due!));
export interface Series { name: string; books: Book[] }
/** Series with at least two books here, in order. */
export function series(all: Book[]): Series[] {
  const m = new Map<string, Book[]>();
  for (const b of all) if (b.ser) m.set(b.ser, [...(m.get(b.ser) ?? []), b]);
  return [...m].filter(([, L]) => L.length > 1).map(([name, L]) => ({ name, books: L.sort((a, b) => (a.n ?? 99) - (b.n ?? 99) || a.t.localeCompare(b.t)) })).sort((a, b) => a.name.localeCompare(b.name));
}
/** "Name #2" as typed: the series and the place in it. */
export function readSeries(s: string): { ser: string; n: number | null } {
  const m = /^(.*?)[\s,]*#?\s*(\d+(?:\.\d+)?)$/.exec(s.trim());
  return m && m[1].trim() ? { ser: m[1].trim(), n: Number(m[2]) } : { ser: s.trim(), n: null };
}
