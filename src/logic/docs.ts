// Documents in the hub's log: pure logic (no DOM, no fetch). Trips, the packing list, the inventory and
// books are all kept this way (docs/things.md). A document is one `doc` record, whole each time. The parts
// that several devices change at once (each packing line, to-do, flight) are records of their own, so
// ticking one thing on the phone and another on the laptop never undoes either.
import type { DocRec, Records } from "../hub/records.ts";

export type Obj = Record<string, any>;
export type Out = { k: "doc"; id: string; c?: Obj; del?: true };
const PRE = "jonodash:doc:";
/** Collections, and which fields of their documents are kept entry by entry. */
export const PARTS: Record<string, readonly string[]> = {
  inventory: [], places: [], books: [], prefs: [], flick: [], trips: ["legs", "todo", "pack", "sets"], packing: ["items", "sets"],
};
const seg = (s: string) => encodeURIComponent(s);
export const docId = (col: string, id: string, part?: string, key?: string) => PRE + [col, id, ...(part ? [part, key!] : [])].map(seg).join("/");
const isObj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);
// a part's entry can be a plain value (a set that's on): it goes in a box, as records hold objects
const box = (x: unknown): Obj => (isObj(x) ? x : { _: x });
const unbox = (c: Obj): unknown => ("_" in c ? c._ : c);

/** Every document of a collection, put together from its records. */
export function docs(records: Records, col: string): Record<string, Obj> {
  const out: Record<string, Obj> = {}, parts: [string[], Obj][] = [], pre = `${PRE}${seg(col)}/`;
  for (const r of Object.values(records)) {
    if (r.k !== "doc" || r.del || !r.id.startsWith(pre)) continue;
    let at: string[];
    try { at = r.id.slice(pre.length).split("/").map(decodeURIComponent); } catch { continue; }
    const c = (r as DocRec).c;
    if (at.length === 1) {
      out[at[0]] = { ...c };
      for (const p of PARTS[col] ?? []) out[at[0]][p] = {};
    } else if (at.length === 3) parts.push([at, c]);
  }
  for (const [[id, p, key], c] of parts) if (out[id] && PARTS[col]?.includes(p)) out[id][p][key] = unbox(c);
  return out;
}

const cOf = (records: Records, id: string): Obj | null => { const r = records[id] as DocRec | undefined; return r && !r.del && r.c ? r.c : null; };
/** What to save for a change: fields go over what's there; in a part, only the entries named change. */
export function patch(records: Records, col: string, id: string, change: Obj): Out[] {
  const out: Out[] = [], top: Obj = {};
  for (const [f, v] of Object.entries(change)) {
    if (!PARTS[col]?.includes(f) || !isObj(v)) { top[f] = v; continue; }
    for (const [key, x] of Object.entries(v)) {
      const rid = docId(col, id, f, key), had = cOf(records, rid);
      out.push({ k: "doc", id: rid, c: isObj(x) ? { ...(had && !("_" in had) ? had : {}), ...x } : box(x) });
    }
  }
  const base = docId(col, id), had = cOf(records, base);
  if (Object.keys(top).length || !had) out.unshift({ k: "doc", id: base, c: { ...had, ...top } });
  return out;
}
/** A whole document gone, with all its parts. */
export function remove(records: Records, col: string, id: string): Out[] {
  const base = docId(col, id);
  return Object.values(records).filter((r) => r.k === "doc" && !r.del && (r.id === base || r.id.startsWith(`${base}/`))).map((r) => ({ k: "doc", id: r.id, del: true }));
}
/** Changes when any of these collections do. */
export const signature = (records: Records, cols: string[]) => Object.values(records)
  .filter((r) => r.k === "doc" && cols.some((c) => r.id.startsWith(`${PRE}${seg(c)}/`))).map((r) => `${r.id} ${r.v} ${r.dev}`).join("\n");

// ---------------------------------------------------------------- the file they're loaded from
export interface ThingsFile { kind: "jono-things"; at: string; docs: Record<string, Record<string, Obj>> }
export function readThings(text: string): ThingsFile {
  let f: any;
  try { f = JSON.parse(text); } catch { throw new Error("That file isn't a things file."); }
  if (f?.kind !== "jono-things" || !isObj(f.docs) || Number.isNaN(Date.parse(f.at))) throw new Error("That file isn't a things file.");
  return f;
}
/** The records to save for a file. Whatever was changed (or removed) here after the file was made stays as it is. */
export function thingRecords(f: ThingsFile, records: Records): Out[] {
  const made = Date.parse(f.at), out: Out[] = [];
  for (const [col, ds] of Object.entries(f.docs)) {
    if (!(col in PARTS) || !isObj(ds)) continue;
    for (const [id, d] of Object.entries(ds)) {
      if (!isObj(d) || records[docId(col, id)]?.del) continue;
      out.push(...patch({}, col, id, d).filter((r) => !records[r.id] || records[r.id].v < made));
    }
  }
  return out;
}
