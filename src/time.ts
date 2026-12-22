// Time helpers. Pure: every function takes the instant and the time zone it needs.
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
/** Entries before 4am count for the previous day (the same rule as Now's diary days). */
export const DAY_START_HOUR = 4;

export const localZone = (): string => {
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

/**
 * The instant a wall-clock time happens in `tz`. A time skipped by a DST jump moves forward by
 * the jump; a repeated one gives the first.
 */
export function instantOfWall(y: number, m: number, d: number, h: number, mi: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const before = offsetAt(guess - DAY, tz);
  const after = offsetAt(guess + DAY, tz);
  const fits = [guess - before, guess - after].filter((t) => {
    const w = wallOf(t, tz);
    return w.y === y && w.m === m && w.d === d && w.h === h && w.mi === mi;
  });
  // none fits: the time was skipped, so it lands as far after the jump as it was meant to be
  return fits.length ? Math.min(...fits) : guess - before;
}

/** The start (4am) of the day `now` counts toward, in `tz`. */
export function dayStart(now: number, tz: string, hour = DAY_START_HOUR): number {
  const w = wallOf(now, tz);
  const base = new Date(Date.UTC(w.y, w.m - 1, w.d));
  if (w.h < hour) base.setUTCDate(base.getUTCDate() - 1);
  return instantOfWall(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), hour, 0, tz);
}

/** The next day's start after a day start (23 or 25 hours across a DST change). */
export function nextDayStart(start: number, tz: string, hour = DAY_START_HOUR): number {
  return dayStart(start + DAY + 2 * HOUR, tz, hour);
}

// ---------------------------------------------------------------- words

/** "1h 05m", "12m", "0m" */
export function dur(ms: number): string {
  const m = Math.max(0, Math.round(ms / MIN));
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** "9:05 am" in `tz` */
export function clock(ms: number, tz: string): string {
  return new Date(ms).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).toLowerCase().replace(/\s+/g, " ");
}

/** "just now", "5 min ago", "3 h ago", "2 days ago" */
export function ago(ms: number, now: number): string {
  const d = Math.max(0, now - ms);
  if (d < MIN) return "just now";
  if (d < HOUR) return `${Math.round(d / MIN)} min ago`;
  if (d < DAY) return `${Math.round(d / HOUR)} h ago`;
  const n = Math.round(d / DAY);
  return n === 1 ? "a day ago" : `${n} days ago`;
}

/** Short zone name ("PST", "GMT+9") at an instant. */
export function zoneName(ms: number, tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(new Date(ms)).find((p) => p.type === "timeZoneName")?.value ?? tz;
  } catch { return tz; }
}
