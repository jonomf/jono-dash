// How long ago a day was, in plain words. Days are YYYY-MM-DD.
const at = (d: string) => { const [y, m, n] = d.split("-").map(Number); return Date.UTC(y, m - 1, n) / 86_400_000; };
export function sinceDay(day: string, today: string): string {
  const n = Math.round(at(today) - at(day));
  if (n < 0) return dayText(day, today);
  if (n < 2) return n ? "yesterday" : "today";
  if (n < 14) return `${n} days ago`;
  if (n < 60) return `${Math.round(n / 7)} weeks ago`;
  return n < 700 ? `${Math.round(n / 30.44)} months ago` : `${Math.round(n / 365.25)} years ago`;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function dayText(day: string, today: string): string {
  const [y, m, d] = day.split("-");
  return `${MONTHS[Number(m) - 1]} ${Number(d)}${y === today.slice(0, 4) ? "" : `, ${y}`}`;
}
