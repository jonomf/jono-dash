// The outbox: records made here (the doing ring's answers), kept in this browser until the hub has
// them. Pure. The rules are Now's (hub/PROTOCOL.md "Merging" and "Sync order"):
//   - a record made here gets `v` = max(now, the version it replaces + 1) and `dev` = this device,
//     and shows here at once (it's merged into the saved copy like any other record);
//   - it's pushed first, then the hub is read, in the same request; a record waiting in the outbox
//     gets its `v` again when it's pushed (max(push time, the v it had)), so an edit made here
//     offline still beats a version made elsewhere before it was sent, as Now's own do;
//   - only the newest of each id waits: changing a step twice offline sends it once.
import { merge, type Records } from "./records.ts";

export type OutRec = Record<string, unknown> & { k: string; id: string; v: number; dev: string };

/** Push this many at most per request (the hub appends one row each). */
export const PUSH_BATCH = 50;
/** And roughly this much text at most (a movies file can be big); one record always goes. */
export const PUSH_CHARS = 200_000;

/** The front of the outbox that fits in one request. */
export function front(box: OutRec[]): OutRec[] {
  const out: OutRec[] = [];
  let size = 0;
  for (const r of box) {
    size += JSON.stringify(r).length;
    if (out.length && (out.length >= PUSH_BATCH || size > PUSH_CHARS)) break;
    out.push(r);
  }
  return out;
}

/** Gives fresh records their version and device. `have`: what's saved here now. */
export function stamp(recs: (Record<string, unknown> & { k: string; id: string })[], have: Records, now: number, dev: string): OutRec[] {
  return recs.map((r) => ({ ...r, v: Math.max(now, (have[r.id]?.v ?? 0) + 1), dev }));
}

/** Adds stamped records to the outbox; a newer record for an id replaces the one waiting. */
export function enqueue(box: OutRec[], recs: OutRec[]): OutRec[] {
  const ids = new Set(recs.map((r) => r.id));
  return [...box.filter((r) => !ids.has(r.id)), ...recs];
}

/** The next batch to push, re-versioned for the moment it's sent. */
export function batch(box: OutRec[], now: number): OutRec[] {
  return front(box).map((r) => ({ ...r, v: Math.max(now, r.v) }));
}

/**
 * After the hub took a batch: those records leave the outbox. `taken` is the batch as it was in
 * the outbox (before re-versioning), so one queued again meanwhile (another version) stays.
 */
export function sent(box: OutRec[], taken: OutRec[]): OutRec[] {
  const done = new Map(taken.map((r) => [r.id, r.v]));
  return box.filter((r) => done.get(r.id) !== r.v);
}

/** The saved copy with what was just made or pushed in it (newest version wins, as always). */
export const local = (records: Records, recs: OutRec[]): Records => merge(records, recs);
