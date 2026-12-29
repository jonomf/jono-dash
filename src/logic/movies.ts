// Movies: pure logic (no DOM, no fetch). The list, the facts (where each movie is showing, library
// copies) and the changes made here, put together. Shapes and storage: docs/movies.md.
// Nothing personal in here: the names, the library, the services that are on all come from the data.
import type { MovieRec, MoviesRec, Rec, Records } from "../hub/records.ts";

export type Status = "want" | "seen" | "gone";
export type LibStatus = "" | "want" | "hold" | "ready" | "out";
/** What can be changed on the page; also what a list entry can carry. */
export interface MovieFields {
  t: string; y: number | null; st: Status; r?: number; note?: string; on?: string; with?: string[]; for?: string[];
  fav?: number; again?: number; lib?: LibStatus; due?: string; at?: string;
}
export interface ListMovie extends MovieFields { k: string; rec?: string[]; lists?: string[]; own?: string; src?: string; o?: number; tv?: number;
  /** its place on a ranked list: list -> number */
  nth?: Record<string, number> }
export interface MovieList {
  asof: string;
  movies: Record<string, ListMovie>;
  /** services that are on until changed on the page */
  services: string[];
  /** lists being worked through, in order */
  lists: string[];
  /** groups a movie can be saved for: id -> label */
  groups: Record<string, string>;
  links?: { t: string; u: string }[];
  library?: { name: string; base: string; holds?: string };
  vault?: string;
}
export interface Copy { id: string; f: string; av: number; tot: number; held: number }
export interface Fact { rt?: number; g?: string[]; im?: number; tm?: number; dir?: string; cast?: string; sv?: Record<string, string>; rent?: number; jw?: string; p?: string; lib?: Copy[] }
export interface Facts { asof: string; m: Record<string, Fact> }
export interface Movie extends ListMovie { f: Fact }
export interface MovieData { list: MovieList; facts: Facts }

export const PREFS_KEY = "_prefs";
export const recId = (key: string) => `jonodash:movie:${key}`;
const chunkId = (set: string, i: number) => `jonodash:movies:${set}:${i}`;
/** A hub cell holds 50,000 characters. */
export const CHUNK = 40_000;

// ---------------------------------------------------------------- packing (gzip, base64, in pieces)
async function through(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>) as unknown as BodyInit).arrayBuffer());
}
export async function pack(set: string, value: unknown, at: number, have: Records = {}): Promise<Record<string, any>[]> {
  const z = await through(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream("gzip"));
  let bin = "";
  for (let i = 0; i < z.length; i += 8192) bin += String.fromCharCode(...z.subarray(i, i + 8192));
  const b64 = btoa(bin), n = Math.ceil(b64.length / CHUNK);
  const out: Record<string, any>[] = Array.from({ length: n }, (_, i) => ({ k: "movies", id: chunkId(set, i), set, i, n, at, z: b64.slice(i * CHUNK, (i + 1) * CHUNK) }));
  // fewer pieces than last time: delete the rest
  for (let i = n; have[chunkId(set, i)] && !have[chunkId(set, i)].del; i++) out.push({ k: "movies", id: chunkId(set, i), del: true });
  return out;
}
/** The pieces of a set, when they're all there and belong together. */
export function pieces(records: Records, set: string): MoviesRec[] | null {
  const first = records[chunkId(set, 0)] as MoviesRec | undefined;
  if (!first || first.del) return null;
  const out: MoviesRec[] = [];
  for (let i = 0; i < first.n; i++) {
    const p = records[chunkId(set, i)] as MoviesRec | undefined;
    if (!p || p.del || p.at !== first.at || p.n !== first.n) return null;
    out.push(p);
  }
  return out;
}
export async function unpack<T>(ps: MoviesRec[]): Promise<T> {
  const bin = atob(ps.map((p) => p.z).join(""));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(await through(bytes, new DecompressionStream("gzip"))));
}

// ---------------------------------------------------------------- the movies
export const changesOf = (records: Records, key: string): Record<string, unknown> => {
  const r = records[recId(key)] as MovieRec | undefined;
  return r && !r.del && r.c ? r.c : {};
};
/** Every movie: the list entry, with changes on top, and its facts. */
export function movies(d: MovieData, records: Records): Movie[] {
  const keys = new Set(Object.keys(d.list.movies));
  const pre = recId("");
  for (const r of Object.values(records) as Rec[]) if (r.k === "movie" && !r.del && r.id.startsWith(pre)) keys.add(r.id.slice(pre.length));
  keys.delete(PREFS_KEY);
  const out: Movie[] = [];
  for (const k of keys) {
    const blank: Partial<ListMovie> = { t: k, y: null, st: "want" };
    const m = { ...blank, ...d.list.movies[k], ...changesOf(records, k), k, f: d.facts.m[k] ?? {} } as Movie;
    if (m.st !== "gone") out.push(m);
  }
  return out;
}
export function services(d: MovieData, records: Records): string[] {
  const on = changesOf(records, PREFS_KEY).on;
  return Array.isArray(on) ? on.filter((s): s is string => typeof s === "string") : d.list.services;
}

export const SERVICES: Record<string, string> = {
  netflix: "Netflix", max: "HBO Max", prime: "Prime Video", peacock: "Peacock", yttv: "YouTube TV", fubo: "Fubo",
  disney: "Disney+", hulu: "Hulu", paramount: "Paramount+", apple: "Apple TV+", mgm: "MGM+", criterion: "Criterion",
  shudder: "Shudder", crunchyroll: "Crunchyroll", mubi: "MUBI", kanopy: "Kanopy", hoopla: "hoopla",
  tubi: "Tubi", pluto: "Pluto TV", roku: "Roku Channel", plex: "Plex", ytfree: "YouTube (free)", primefree: "Prime (free with ads)", fandango: "Fandango (free)",
};
export const CARD = ["kanopy", "hoopla"];
export const FREE = ["tubi", "pluto", "roku", "plex", "ytfree", "primefree", "fandango"];
export const SUBS = Object.keys(SERVICES).filter((s) => !CARD.includes(s) && !FREE.includes(s));

export const mine = (m: Movie, on: string[]) => Object.keys(SERVICES).filter((s) => m.f.sv?.[s] && on.includes(s));
export const others = (m: Movie, on: string[]) => Object.keys(SERVICES).filter((s) => m.f.sv?.[s] && !on.includes(s));
const sum = (m: Movie, f: (c: Copy) => number) => (m.f.lib ?? []).reduce((n, c) => n + f(c), 0);
export const onShelf = (m: Movie) => sum(m, (c) => c.av);
export const copies = (m: Movie) => sum(m, (c) => c.tot);
export const waiting = (m: Movie) => sum(m, (c) => c.held);
/** 0 to 100, from IMDb and Rotten Tomatoes, whichever there are. */
export function score(m: Movie): number {
  const a = [m.f.im ? m.f.im * 10 : null, m.f.tm ?? null].filter((x): x is number => x !== null);
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
}
/** The movies on a list: by place when the list is ranked, else oldest first. */
export const onList = (all: Movie[], l: string) => all.filter((m) => m.lists?.includes(l)).sort((a, b) => (a.nth?.[l] ?? 9999) - (b.nth?.[l] ?? 9999) || (a.y ?? 0) - (b.y ?? 0));
export const length = (n?: number) => (n ? `${n >= 60 ? `${Math.floor(n / 60)}h ` : ""}${n % 60 ? `${n % 60}m` : ""}`.trim() : "");
export const keyFor = (t: string, y: number | null) =>
  (t.normalize("NFKD").replace(/[\u0300-\u036f']/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "movie").slice(0, 80) + (y ? `-${y}` : "");
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Whole days from today to a YYYY-MM-DD day (negative when it's past). */
export function daysTo(day: string, now: Date): number {
  const [y, m, d] = day.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}
export const https = (u?: string) => (/^https:\/\//.test(u ?? "") ? u! : "");

// ---------------------------------------------------------------- the file movies are loaded from
export interface MoviesFile { kind: "jono-movies"; list: MovieList; facts?: Facts; changes?: Record<string, Record<string, unknown>> }
export function readFile(text: string): MoviesFile {
  let f: any;
  try { f = JSON.parse(text); } catch { throw new Error("That file isn't a movies file."); }
  if (f?.kind !== "jono-movies" || !f.list?.movies || typeof f.list.movies !== "object") throw new Error("That file isn't a movies file.");
  const l = f.list;
  return { ...f, list: { ...l, services: l.services ?? [], lists: l.lists ?? [], groups: l.groups ?? {} } };
}
/** The records to save for a file. Changes made on the page stay unless the file's are newer. */
export async function recordsFor(f: MoviesFile, records: Records, at: number): Promise<Record<string, any>[]> {
  const out = await pack("list", f.list, at, records);
  if (f.facts?.m) out.push(...(await pack("facts", f.facts, at, records)));
  for (const [k, c] of Object.entries(f.changes ?? {})) {
    if (String(c.at ?? "") > String(changesOf(records, k).at ?? "")) out.push({ k: "movie", id: recId(k), c });
  }
  return out;
}
