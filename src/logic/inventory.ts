// The inventory: pure logic. Things you own, where each one is, and when that was last confirmed.
import type { Records } from "../hub/records.ts";
import { docs } from "./docs.ts";

export type Status = "active" | "have" | "borrowed" | "second" | "stored" | "coming" | "want" | "unsure" | "other" | "gone";
export interface Thing {
  k: string; name: string; group?: string; kind?: string; status: Status; model?: string; details?: string; note?: string;
  /** its role in the lineup, and its order there */
  slot?: string; o?: number;
  /** where it is, and the day (or month) that was last confirmed */
  place?: string; placeAt?: string;
  got?: string; value?: string | number; serial?: string; src?: string; at?: string;
}
export const STATUS: Record<Status, string> = { active: "In use", have: "Have it", borrowed: "On loan to you", second: "Secondary", stored: "Stored", coming: "On the way", want: "Considering", unsure: "Still have it?", other: "Not yours", gone: "Gone" };
export const planned = (s: Status) => s === "coming" || s === "want";
export const away = (s: Status) => s === "other" || s === "gone";
export const inHand = (t: Thing) => !planned(t.status) && !away(t.status);
export const groupOf = (t: Thing) => t.group || "Other";
/** A place not confirmed for this many days is worth another look. */
export const STALE = 180;

export const KIND: Record<string, string> = { laptop: "Laptop", desktop: "Desktop", phone: "Phone", tablet: "Tablet", headset: "Headset", strings: "Strings", keys: "Keys", drums: "Drums", small: "Small instrument", gear: "Controller or gear", audio: "Audio", game: "Gaming", camera: "Camera and recording", desk: "Desk gear", sport: "Sports", bag: "Bag", home: "Household", other: "Other" };
export const PLURAL: Record<string, string> = { laptop: "Laptops", desktop: "Desktops", phone: "Phones", tablet: "Tablets", headset: "Headsets", small: "Small instruments", gear: "Controllers and gear", bag: "Bags" };
/** kinds offered per group; a group not listed here gets them all */
export const KINDS: Record<string, string[]> = { Computers: ["laptop", "desktop", "phone", "tablet", "headset", "other"], Instruments: ["strings", "keys", "drums", "small", "gear", "other"], Gear: ["audio", "game", "camera", "desk", "sport", "bag", "home", "other"] };

export function things(records: Records): Thing[] {
  return Object.entries(docs(records, "inventory")).map(([k, d]) => ({ ...d, k, name: String(d.name ?? k), status: (d.status in STATUS ? d.status : "have") as Status }) as Thing)
    .sort((a, b) => (a.o ?? 99) - (b.o ?? 99) || a.name.localeCompare(b.name));
}
/** The id a place is kept under. */
export const placeId = (n: string) => n.trim().toLowerCase().slice(0, 100);
/** Every place in use, plus the ones kept after they emptied; the first spelling of each wins. */
export function places(all: Thing[], records: Records): string[] {
  const m = new Map<string, string>();
  for (const n of [...all.filter(inHand).map((t) => t.place), ...Object.values(docs(records, "places")).map((p) => p.name as string)]) if (n && !m.has(placeId(n))) m.set(placeId(n), n);
  return [...m.values()].sort((a, b) => a.localeCompare(b));
}
const DATE = /^(\d{4})-(\d\d)(?:-(\d\d))?$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A day (YYYY-MM-DD) or just a month (YYYY-MM), in words. */
export function dateText(s?: string): string {
  const m = DATE.exec(s ?? "");
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[3] ? `${Number(m[3])}, ` : ""}${m[1]}` : "";
}
export function daysSince(s: string | undefined, today: string): number | null {
  const at = (x: string) => { const m = DATE.exec(x); return m ? Date.UTC(+m[1], +m[2] - 1, +(m[3] ?? 1)) / 86_400_000 : null; };
  const a = at(s ?? ""), b = at(today);
  return a === null || b === null ? null : Math.round(b - a);
}
export const toConfirm = (t: Thing, today: string) => { const n = daysSince(t.placeAt, today); return !!t.place && (n === null || n > STALE); };
export const worth = (t: Thing) => parseFloat(String(t.value ?? "").replace(/[^0-9.]/g, "")) || 0;
/** An id from a name that nothing else has. */
export function freeId(name: string, used: Record<string, unknown> | string[]): string {
  const has = Array.isArray(used) ? new Set(used) : new Set(Object.keys(used));
  const base = name.normalize("NFKD").replace(/[\u0300-\u036f']/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "item";
  for (let i = 1; ; i++) { const k = i === 1 ? base : `${base}-${i}`; if (!has.has(k)) return k; }
}
