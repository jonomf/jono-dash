// The unpacked movie list and facts, kept while their records don't change. Unpacking takes a
// moment: `movieData` answers null the first time and calls `again` when it's ready.
import type { MoviesRec, Records } from "../hub/records.ts";
import { pieces, unpack, type Facts, type MovieData, type MovieList } from "../logic/movies.ts";

const sig = (ps: MoviesRec[] | null) => (ps ? `${ps[0].at}/${ps[0].v}/${ps[0].dev}` : "");
let have: { sig: string; data: MovieData } | null = null;
let doing = "";
let failed = "";

export type Ready = { state: "none" | "loading" | "broken"; data: null } | { state: "ready"; data: MovieData };
export function movieData(records: Records, again: () => void): Ready {
  const l = pieces(records, "list"), f = pieces(records, "facts");
  // pieces still arriving: keep showing what there was
  if (!l) return have ? { state: "ready", data: have.data } : { state: "none", data: null };
  const s = `${sig(l)} ${sig(f)}`;
  if (have?.sig !== s && doing !== s && failed !== s) {
    doing = s;
    Promise.all([unpack<MovieList>(l), f ? unpack<Facts>(f) : Promise.resolve<Facts>({ asof: "", m: {} })])
      .then(([list, facts]) => { have = { sig: s, data: { list, facts } }; }, () => { failed = s; })
      .finally(() => { if (doing === s) doing = ""; again(); });
  }
  return have ? { state: "ready", data: have.data } : failed === s ? { state: "broken", data: null } : { state: "loading", data: null };
}
