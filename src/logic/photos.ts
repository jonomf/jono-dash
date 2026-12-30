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
