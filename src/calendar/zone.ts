// Time-zone helpers for the calendar. Self-contained (no imports) so the calendar folder can be
// copied or packaged on its own. Pure: every function takes the instant and the zone it needs.
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export const deviceZone = (): string => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
};

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function partsFmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

export interface Wall { y: number; m: number; d: number; h: number; mi: number; s: number }

/** The wall clock in `tz` at instant `ms`. */
export function wallOf(ms: number, tz: string): Wall {
  const p: Record<string, number> = {};
  for (const x of partsFmt(tz).formatToParts(new Date(ms))) if (x.type !== "literal") p[x.type] = Number(x.value);
  return { y: p.year, m: p.month, d: p.day, h: p.hour === 24 ? 0 : p.hour, mi: p.minute, s: p.second };
}

/** How far `tz` is ahead of UTC at instant `ms`, in ms. */
export function offsetAt(ms: number, tz: string): number {
  const w = wallOf(ms, tz);
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000;
}

/** The instant a wall-clock time happens in `tz`. A skipped time moves forward by the jump; a repeated one gives the first. */
export function instantOfWall(y: number, m: number, d: number, h: number, mi: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const before = offsetAt(guess - DAY, tz);
  const after = offsetAt(guess + DAY, tz);
  const fits = [guess - before, guess - after].filter((t) => {
    const w = wallOf(t, tz);
    return w.y === y && w.m === m && w.d === d && w.h === h && w.mi === mi;
  });
  return fits.length ? Math.min(...fits) : guess - before;
}

/** The start of the day `at` counts toward in `tz`, when days start at `hour` (0 = midnight, 4 = Now's 4am). */
export function dayStartAt(at: number, tz: string, hour = 0): number {
  const w = wallOf(at, tz);
  const base = new Date(Date.UTC(w.y, w.m - 1, w.d));
  if (w.h < hour) base.setUTCDate(base.getUTCDate() - 1);
  return instantOfWall(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), hour, 0, tz);
}

/** The calendar date (y, m, d) a day start belongs to: the wall date at `hour` on that day. */
export function dateOfDay(start: number, tz: string): { y: number; m: number; d: number } {
  const w = wallOf(start + 2 * HOUR, tz); // safely inside the day even if the start hour was skipped
  return { y: w.y, m: w.m, d: w.d };
}

/** The day start `n` days after (or before) the one starting at `start`. */
export function addDays(start: number, n: number, tz: string, hour = 0): number {
  const { y, m, d } = dateOfDay(start, tz);
  const base = new Date(Date.UTC(y, m - 1, d + n));
  return instantOfWall(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), hour, 0, tz);
}

/** "9:05 am" in `tz` */
export function clock(ms: number, tz: string): string {
  return new Date(ms).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).toLowerCase().replace(/\s+/g, " ");
}

/** "9 am", "12 pm", "9:30 am" (minutes only when not on the hour) */
export function hourLabel(ms: number, tz: string): string {
  const w = wallOf(ms, tz);
  const h12 = w.h % 12 === 0 ? 12 : w.h % 12;
  return `${h12}${w.mi ? `:${String(w.mi).padStart(2, "0")}` : ""} ${w.h < 12 ? "am" : "pm"}`;
}

/** "1h 05m", "12m" */
export function dur(ms: number): string {
  const m = Math.max(0, Math.round(ms / MIN));
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** Short zone name ("PST", "GMT+9") at an instant. */
export function zoneName(ms: number, tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(new Date(ms)).find((p) => p.type === "timeZoneName")?.value ?? tz;
  } catch { return tz; }
}

/** Is `tz` a zone this browser knows? */
export function validZone(tz: string): boolean {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}
