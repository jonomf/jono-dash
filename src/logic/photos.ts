// People's pictures: small ones the phone passes on from Flick, kept in the hub as `doc` records of
// `faces` (hub/PROTOCOL.md in now-widget, "People's pictures"). They're never in this repo or in the site;
// they come with the rest of the log, and only a real picture is ever drawn. Pure.
import type { DocRec, Records } from "../hub/records.ts";

const PRE = "jonodash:doc:faces/";
const key = (name: string) => name.trim().toLowerCase();
const known = new WeakMap<Records, Map<string, string>>();

function all(records: Records): Map<string, string> {
  let m = known.get(records);
  if (!m) {
    m = new Map();
    for (const r of Object.values(records)) {
      if (r.k !== "doc" || r.del || !r.id.startsWith(PRE)) continue;
      const { n, m: type, p } = (r as DocRec).c ?? {};
      if (typeof n !== "string" || typeof p !== "string" || typeof type !== "string") continue;
      if (/^(webp|png|jpeg)$/.test(type) && /^[A-Za-z0-9+/]+={0,2}$/.test(p)) m.set(key(n), `data:image/${type};base64,${p}`);
    }
    known.set(records, m);
  }
  return m;
}
/** The person's picture as an address an <img> takes, by the name they have in the log. */
export const photoOf = (records: Records, name: string): string | undefined => all(records).get(key(name));

// ---------------------------------------------------------------- his photos on the shelves ("Photos" there)
const SHOTS = "jonodash:doc:photos/";
/** One he shared to Now: a small copy, and where the full one is in his Drive once it's there. */
export interface Shot { id: string; ts: number; w: number; h: number; src: string; words: string; full: string | null }
const shot = new WeakMap<Records, Shot[]>();
const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;

/** All that are kept here, oldest first. */
export function shots(records: Records): Shot[] {
  let out = shot.get(records);
  if (!out) {
    out = [];
    for (const r of Object.values(records)) {
      if (r.k !== "doc" || r.del || !r.id.startsWith(SHOTS)) continue;
      const id = r.id.slice(SHOTS.length);
      const { ts, w, h, m, p, t } = (r as DocRec).c ?? {};
      if (id.includes("/") || !num(ts) || !num(w) || !num(h)) continue;
      if (typeof m !== "string" || !/^(webp|png|jpeg)$/.test(m) || typeof p !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(p)) continue;
      const f = records[`${r.id}/full`];
      const file = f && !f.del ? (f as DocRec).c?.f : null;
      out.push({ id, ts, w, h, src: `data:image/${m};base64,${p}`, words: typeof t === "string" ? t : "", full: typeof file === "string" && /^[\w-]{10,100}$/.test(file) ? `https://drive.google.com/file/d/${file}/view` : null });
    }
    out.sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
    shot.set(records, out);
  }
  return out;
}
/** What to save to take one off its shelf: both its records go; the file in Drive stays. */
export const takeOff = (records: Records, id: string) => [`${SHOTS}${id}`, `${SHOTS}${id}/full`]
  .filter((x, i) => i === 0 || records[x]).map((x) => ({ k: "doc", id: x, del: true as const }));
