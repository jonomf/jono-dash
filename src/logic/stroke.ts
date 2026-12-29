// One stroke on a Flick ring, from pointer down to up. The same rules as the phone's (flick-widget
// Recognizer.kt), so the same movement picks the same thing. Pure.
//   - Flicking: each straight part of the stroke picks a direction. A sharp turn after a part that points
//     at a folder goes into it. Letting go on a folder carries on the same way through it.
//   - Holding still: from then on the item under the pointer counts, turns don't, and holding on a folder
//     opens it there. Letting go on a folder leaves its ring open.
import { angle, sector } from "./ring.ts";

export interface P { x: number; y: number }
export interface Item<T> { label: string; glyph: string; do?: T; folder?: (Item<T> | null)[] }
export type Items<T> = (Item<T> | null)[];

export type Result<T> =
  | { kind: "pick"; item: Item<T>; path: number[] }
  /** show this folder's ring and wait */
  | { kind: "open"; path: number[] }
  | { kind: "tap" }
  /** an empty direction, or back to the middle */
  | { kind: "none" };

export const GEOMETRY = { minStroke: 26, minAfterTurn: 22, still: 7, dwellMs: 450, turnDeg: 55 };

const dist = (a: P, b: P) => Math.hypot(b.x - a.x, b.y - a.y);
const angleDiff = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const way = (a: P, b: P) => angle(a.x, a.y, b.x, b.y);

/** The folder at `path` from the root; null when a step isn't a folder. */
export function at<T>(root: Items<T>, path: number[]): Items<T> | null {
  let f: Items<T> = root;
  for (const i of path) { const n = f[i]?.folder; if (!n) return null; f = n; }
  return f;
}
/** The names along a path. */
export function names<T>(root: Items<T>, path: number[]): string[] {
  const out: string[] = [];
  let f: Items<T> | undefined = root;
  for (const i of path) { const s: Item<T> | null | undefined = f?.[i]; if (!s) break; out.push(s.label); f = s.folder; }
  return out;
}
/** Straight on from `path` in direction `i`, through folders, to an item (or an empty spot). */
export function through<T>(root: Items<T>, path: number[], i: number): { item: Item<T> | null; path: number[] } {
  let f = at(root, path), p = path;
  for (;;) {
    const s = f?.[i] ?? null;
    p = [...p, i];
    if (!s?.folder) return { item: s, path: p };
    f = s.folder;
  }
}

export class Stroke<T> {
  readonly root: Items<T>;
  readonly start: P;
  path: number[];
  /** where the current ring's part of the stroke is measured from */
  origin: P;
  hover = -1;
  /** held still at least once: the item under the pointer counts, turns don't */
  aiming = false;
  private g = GEOMETRY;
  private trail: P[];
  private seg = 0;
  private cur: P;
  private stillAt: P;
  private stillSince: number;
  private held = false;
  private travel = 0;

  /** `path`: the ring already open, when the stroke starts on one. */
  constructor(root: Items<T>, p: P, t: number, path: number[] = []) {
    this.root = root;
    this.start = this.origin = this.cur = this.stillAt = p;
    this.path = path;
    this.trail = [p];
    this.stillSince = t;
  }

  get items(): Items<T> { return at(this.root, this.path) ?? []; }

  /** True when a folder was entered. */
  move(p: P, t: number): boolean {
    this.travel += dist(this.cur, p);
    this.cur = p;
    this.trail.push(p);
    if (dist(this.stillAt, p) > this.g.still) { this.stillAt = p; this.stillSince = t; this.held = false; }
    const entered = !this.aiming && this.turned();
    this.look();
    return entered;
  }

  /** Call regularly while it's down. True when holding still changed something. */
  tick(t: number): boolean {
    if (this.held || t - this.stillSince < this.g.dwellMs) return false;
    this.held = true;
    const was = this.aiming;
    this.aiming = true;
    if (this.items[this.hover]?.folder) { this.enter(this.hover, this.cur); this.look(); return true; }
    return !was;
  }

  /** What letting go now would pick: the item and the folders on the way to it. */
  target(): { item: Item<T> | null; path: number[] } | null {
    if (this.hover < 0) return null;
    if (this.aiming) return { item: this.items[this.hover] ?? null, path: [...this.path, this.hover] };
    return through(this.root, this.path, this.hover);
  }

  up(p: P, t: number): Result<T> {
    if (p.x !== this.cur.x || p.y !== this.cur.y) this.move(p, t);
    const to = this.target();
    if (!to) return this.travel < this.g.minStroke && !this.aiming ? { kind: "tap" } : { kind: "open", path: this.path };
    if (!to.item) return { kind: "none" };
    if (to.item.folder) return { kind: "open", path: to.path };
    return { kind: "pick", item: to.item, path: to.path };
  }

  private turned(): boolean {
    let q = -1;
    for (let k = this.trail.length - 2; k >= this.seg; k--) if (dist(this.trail[k], this.cur) >= this.g.minAfterTurn) { q = k; break; }
    if (q < 0) return false;
    // the corner: this part's point farthest from where it started
    let c = this.seg, far = -1;
    for (let k = this.seg; k <= q; k++) { const d = dist(this.origin, this.trail[k]); if (d > far) { far = d; c = k; } }
    if (far < this.g.minStroke) return false;
    const a = way(this.origin, this.trail[c]);
    if (angleDiff(a, way(this.trail[q], this.cur)) < this.g.turnDeg) return false;
    const i = sector(a);
    if (!this.items[i]?.folder) return false;
    this.enter(i, this.trail[c]);
    this.seg = c;
    return true;
  }

  private enter(i: number, where: P) {
    this.path = [...this.path, i];
    this.origin = where;
    this.seg = this.trail.length - 1;
    this.hover = -1;
  }

  private look() {
    const need = this.aiming ? this.g.minStroke * 0.6 : this.g.minStroke;
    this.hover = dist(this.origin, this.cur) < need ? -1 : sector(way(this.origin, this.cur));
  }
}
