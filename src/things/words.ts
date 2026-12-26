// Days in plain words. Days are YYYY-MM-DD (or a local time starting with one); `today` is one too.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const utc = (d: string) => { const [y, m, n] = d.slice(0, 10).split("-").map(Number); return Date.UTC(y, m - 1, n); };
/** "Dec 27", "Sun Dec 27", and with the year when it isn't this one. */
export function dayWords(d: string, today: string, week = false): string {
  const t = new Date(utc(d));
  return `${week ? `${WEEK[t.getUTCDay()]} ` : ""}${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}${d.slice(0, 4) === today.slice(0, 4) ? "" : `, ${d.slice(0, 4)}`}`;
}
export const daysTo = (d: string, today: string) => Math.round((utc(d) - utc(today)) / 86_400_000);
export function inDays(d: string, today: string): string {
  const n = daysTo(d, today);
  return n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "yesterday" : n > 0 ? `in ${n} days` : `${-n} days ago`;
}
