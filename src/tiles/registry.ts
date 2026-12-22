// Tiles: each project adds one. A tile is a small module with an id, a title, a "today" view and
// a link into its full app. The dashboard only arranges them.
import type { Records } from "../hub/records.ts";

export interface TileContext {
  records: Records;
  now: number;
  /** the time zone the dashboard shows times in */
  tz: string;
  /** is a hub set up in Settings? */
  connected: boolean;
  /** when the hub last answered (ms), or null */
  lastSync: number | null;
  /** the hub's own sheet, when it says */
  sheetUrl: string | null;
}

export interface TileLink { href: string; label: string }

export interface Tile {
  /** short, unique, lowercase: "now", "plan" */
  id: string;
  title: string;
  /** one line under the title */
  blurb?: string;
  /** "wide" takes two columns on a wide screen */
  size?: "normal" | "wide" | "small";
  /** "coming": a slot with no data yet */
  status?: "live" | "coming";
  /** the full app, or null when there's nowhere to go yet */
  link?: (ctx: TileContext) => TileLink | null;
  /** the today view, as HTML (escape anything from the hub with `esc`) */
  today: (ctx: TileContext) => string;
}

const ID = /^[a-z][a-z0-9-]{0,31}$/;

/** Checks the list (unique ids, titles, a today view) and returns it in order. Throws on a bad tile. */
export function defineTiles(list: Tile[]): Tile[] {
  const seen = new Set<string>();
  for (const t of list) {
    if (!t || !ID.test(t.id)) throw new Error(`Tile id must be short lowercase words: ${String(t?.id)}`);
    if (seen.has(t.id)) throw new Error(`Two tiles have the id "${t.id}"`);
    if (!t.title?.trim()) throw new Error(`Tile "${t.id}" needs a title`);
    if (typeof t.today !== "function") throw new Error(`Tile "${t.id}" needs a today view`);
    seen.add(t.id);
  }
  return [...list];
}

/**
 * The tiles in a saved order: ids named first in that order, the rest after in their registry
 * order (so a new tile always shows up). Unknown ids are ignored; hidden ids are left out.
 */
export function arrange(tiles: Tile[], order: string[] = [], hidden: string[] = []): Tile[] {
  const byId = new Map(tiles.map((t) => [t.id, t]));
  const out: Tile[] = [];
  for (const id of order) {
    const t = byId.get(id);
    if (t && !out.includes(t)) out.push(t);
  }
  for (const t of tiles) if (!out.includes(t)) out.push(t);
  return out.filter((t) => !hidden.includes(t.id));
}

/** Escape text for HTML. */
export function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
