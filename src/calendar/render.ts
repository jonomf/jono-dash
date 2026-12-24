// The calendar as HTML. Pure (no DOM), so tiles that build HTML strings can use it directly, and
// mount.ts adds the interaction on top. Colours only through theme tokens (see calendar.css).
import {
  clip, columns, compare, dayWindow, deltaBadge, hourMarks, startWords, stripWindow, wallFrac, weekDays, zoneNote,
  type CalBlock, type Comparison, type Placed, type Track, type Win,
} from "./layout.ts";
import { clock, dateOfDay, deviceZone, dur, HOUR, hourLabel, MIN, wallOf } from "./zone.ts";

export type Tone = "accent" | "accent-2" | "good" | "gold" | "warn" | "mut";

export interface CalendarProps {
  /** "day": vertical timeline; "week": seven columns; "strip": a thin bar for tiles */
  view?: "day" | "week" | "strip";
  /** one track of blocks (or use `tracks`) */
  blocks?: CalBlock[];
  /** side-by-side tracks; a "plan" and an "actual" track are compared */
  tracks?: Track[];
  /** any instant in the day (or week) to show; default `now` */
  date?: number;
  /** draws the now-line; null for none. Default Date.now() */
  now?: number | null;
  /** IANA zone the times are shown in; default the device's */
  tz?: string;
  /** the device's zone (for the "times in …" note); default from the browser */
  deviceTz?: string;
  /** the hour a day starts at (Now days start at 4) */
  dayStartHour?: number;
  /** week: 0 Sunday, 1 Monday */
  weekStart?: number;
  /** px per hour in day and week views */
  hourHeight?: number;
  /** shortest drawn block, px (mount picks 44 on touch screens) */
  minBlockHeight?: number;
  /** CSS max-height of the scrolling area (day, week) */
  height?: string;
  /** accessible name */
  label?: string;
  /** buttons you can tap (true) or plain marks (false, e.g. a strip inside a link) */
  interactive?: boolean;
  /** colour per kind; anything else gets one from its name */
  kindTone?: Record<string, Tone>;
  /** strip: at least this many hours around the blocks, or "day" for the whole day */
  stripHours?: number | "day";
  /** a start this far off the plan counts as late or early (default 5 min) */
  lateAfter?: number;
}

export const DEFAULT_TONES: Record<string, Tone> = {
  task: "accent", leg: "accent-2", checklist: "gold", buffer: "mut", idle: "mut", appt: "warn", travel: "accent-2",
};
const CYCLE: Tone[] = ["accent", "accent-2", "good", "gold"];

export function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
const cls = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]/g, "");
const safeColor = (c?: string) => (c && /^[#a-z0-9(),.%\s-]{1,40}$/i.test(c) ? c : "");

export function toneOf(kind: string, map: Record<string, Tone> = {}): Tone {
  const k = kind.toLowerCase();
  if (map[kind]) return map[kind];
  if (DEFAULT_TONES[k]) return DEFAULT_TONES[k];
  let h = 0;
  for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CYCLE[h % CYCLE.length];
}

const STATUS_WORDS: Record<string, string> = {
  running: "on now", done: "done", todo: "not started", doing: "in progress", paused: "paused", skipped: "skipped", unmarked: "not marked",
};

/** The props with defaults filled in, and the tracks to draw. */
export function resolve(p: CalendarProps) {
  const now = p.now === undefined ? Date.now() : p.now;
  const tz = p.tz || deviceZone();
  const tracks: Track[] = p.tracks?.length ? p.tracks : [{ id: "main", label: "", blocks: p.blocks ?? [] }];
  const plan = tracks.find((t) => t.role === "plan");
  const actual = tracks.find((t) => t.role === "actual");
  const cmp = plan && actual ? compare(plan.blocks, actual.blocks, now ?? Date.now()) : null;
  return {
    view: p.view ?? "day", now, tz, deviceTz: p.deviceTz || deviceZone(), date: p.date ?? now ?? Date.now(),
    hour: p.dayStartHour ?? 0, weekStart: p.weekStart ?? 1, hourHeight: p.hourHeight ?? (p.view === "week" ? 40 : 56),
    minPx: p.minBlockHeight ?? 20, height: p.height ?? "70vh", label: p.label ?? "", interactive: p.interactive ?? true,
    tones: p.kindTone ?? {}, stripHours: p.stripHours ?? 6, lateAfter: p.lateAfter ?? 5 * MIN,
    tracks, plan, actual, cmp,
  };
}
export type Resolved = ReturnType<typeof resolve>;

function blockWords(b: CalBlock, tz: string, r: Resolved, track: Track): string {
  const parts = [`${b.title}`, `${clock(b.start, tz)} to ${clock(b.end, tz)}`, dur(b.end - b.start)];
  if (STATUS_WORDS[b.status]) parts.push(STATUS_WORDS[b.status]);
  if (track.label) parts.unshift(track.label);
  const link = r.cmp && (track === r.actual ? r.cmp.byActual.get(b.id) : track === r.plan ? r.cmp.byPlan.get(b.id) : undefined);
  if (link && track === r.actual) parts.push(`planned ${clock(link.plan.start, tz)}, started ${startWords(link.startDelta)}`);
  if (link && track === r.plan) parts.push(`done ${startWords(link.startDelta)}, took ${dur(link.actualMs)}`);
  if (r.cmp && track === r.plan && r.cmp.missed.includes(b)) parts.push("nothing logged for it");
  if (r.cmp && track === r.actual && r.cmp.unplanned.includes(b)) parts.push("not in the plan");
  return parts.join(", ");
}

/** The block to focus first in a track: the one on now, else the next, else the last. */
function focusId(blocks: CalBlock[], now: number | null): string | null {
  if (!blocks.length) return null;
  const sorted = [...blocks].sort((a, b) => a.start - b.start);
  if (now === null) return sorted[0].id;
  return (sorted.find((b) => b.start <= now && b.end > now) ?? sorted.find((b) => b.start > now) ?? sorted.at(-1)!).id;
}

interface Box { top: number; height: number; left: number; width: number }

function blockHTML(r: Resolved, track: Track, b: CalBlock, box: Box, flags: { cutStart: boolean; cutEnd: boolean }, tabbable: boolean): string {
  const tone = toneOf(b.kind, r.tones);
  const c = safeColor(b.color);
  const link = r.cmp && (track === r.actual ? r.cmp.byActual.get(b.id) : track === r.plan ? r.cmp.byPlan.get(b.id) : undefined);
  const missed = !!(r.cmp && track === r.plan && r.cmp.missed.includes(b));
  const unplanned = !!(r.cmp && track === r.actual && r.cmp.unplanned.includes(b));
  const short = box.height < 40;
  const tiny = box.height < 15;
  const klass = ["cal-b", `tone-${tone}`, `st-${cls(b.status)}`, `k-${cls(b.kind)}`, short ? "cal-short" : "", tiny ? "cal-tiny" : "", flags.cutStart ? "cut-s" : "", flags.cutEnd ? "cut-e" : "",
    missed ? "cal-missed" : "", unplanned ? "cal-unplanned" : "", link ? "cal-linked" : ""].filter(Boolean).join(" ");
  const style = `top:${box.top.toFixed(1)}px;height:${box.height.toFixed(1)}px;left:calc(${box.left.toFixed(3)}% + 1px);width:calc(${box.width.toFixed(3)}% - 3px)${c ? `;--c:${c}` : ""}`;
  let badge = "";
  if (link && track === r.actual && link.actual[0] === b) {
    const d = link.startDelta;
    const kind = d > r.lateAfter ? "late" : d < -r.lateAfter ? "early" : "ok";
    badge = `<span class="cal-badge b-${kind}" aria-hidden="true">${esc(deltaBadge(d))}</span>`;
  } else if (missed) badge = `<span class="cal-badge b-late" aria-hidden="true">missed</span>`;
  const inner = `${badge}<span class="cal-bt">${b.emoji ? `<span class="cal-em" aria-hidden="true">${esc(b.emoji)}</span>` : ""}${esc(b.title)}</span>`
    + `<span class="cal-bw">${clock(b.start, r.tz)}–${clock(b.end, r.tz)}</span>`;
  const attrs = `class="${klass}${badge ? " has-badge" : ""}" style="${style}" data-cal-id="${esc(b.id)}" data-cal-track="${esc(track.id)}" data-cal-min="${Math.round((b.end - b.start) / MIN)}"${link ? ` data-cal-link="${esc(link.plan.id)}"` : ""}`;
  return r.interactive
    ? `<button type="button" ${attrs} tabindex="${tabbable ? 0 : -1}" aria-label="${esc(blockWords(b, r.tz, r, track))}" title="${esc(`${b.title} · ${clock(b.start, r.tz)}–${clock(b.end, r.tz)}`)}">${inner}</button>`
    : `<span ${attrs}>${inner}</span>`;
}

function zoneHTML(r: Resolved, at: number): string {
  const note = zoneNote(r.tz, r.deviceTz, at);
  return note ? `<p class="cal-zone">${esc(note)}</p>` : "";
}

/** "4 of 6 planned done · 2 on time, 1 late · 1 missed · 3 not planned" */
export function compareSummary(cmp: Comparison, plan: CalBlock[], win: Win, lateAfter: number): string {
  const inDay = (b: CalBlock) => b.start < win.end && b.end > win.start;
  const links = cmp.links.filter((l) => inDay(l.plan));
  const planned = plan.filter((b) => inDay(b) && b.kind !== "buffer");
  const late = links.filter((l) => l.startDelta > lateAfter).length;
  const early = links.filter((l) => l.startDelta < -lateAfter).length;
  const ok = links.length - late - early;
  const missed = cmp.missed.filter(inDay).length;
  const extra = cmp.unplanned.filter(inDay).length;
  if (!planned.length) return `Nothing planned${extra ? ` · ${extra} ${extra === 1 ? "entry" : "entries"} logged` : ""}`;
  const bits = [`${links.length} of ${planned.length} planned started`];
  const timing = [ok ? `${ok} on time` : "", late ? `${late} late` : "", early ? `${early} early` : ""].filter(Boolean).join(", ");
  if (timing) bits.push(timing);
  if (missed) bits.push(`${missed} missed`);
  if (extra) bits.push(`${extra} not planned`);
  return bits.join(" · ");
}

// ---------------------------------------------------------------- day

/**
 * A block's drawn height: its real length, stretched to `minPx` when there's room below it (up to
 * the next block in the columns it covers), so short back-to-back blocks stay in one column.
 */
export function drawnHeight(p: Placed, all: Placed[], y: (t: number) => number, minPx: number): number {
  const top = y(p.start);
  const real = Math.max(1, y(p.end) - top);
  if (real >= minPx) return real;
  let room = Infinity;
  for (const q of all) {
    if (q === p || q.start < p.end || q.col + q.span <= p.col || q.col >= p.col + p.span) continue;
    room = Math.min(room, y(q.start) - top - 1);
  }
  return Math.max(real, Math.min(minPx, room));
}

function dayHTML(r: Resolved): string {
  const win = dayWindow(r.date, r.tz, r.hour);
  const len = win.end - win.start;
  const H = Math.round((len / HOUR) * r.hourHeight);
  const PAD = 12;
  const y = (t: number) => PAD + ((t - win.start) / len) * H;
  const compareOn = !!(r.cmp && r.tracks.length === 2 && r.plan && r.actual);
  const ordered = compareOn ? [r.plan!, r.actual!] : r.tracks;

  const marks = hourMarks(win, r.tz, (t) => hourLabel(t, r.tz));
  const lines = marks.map((m, i) => `<i class="cal-hl${m.jump ? " jump" : ""}" style="top:${y(m.t).toFixed(1)}px"></i>`
    + `<span class="cal-hlab${i === 0 ? " first" : ""}" style="top:${y(m.t).toFixed(1)}px">${esc(m.label)}${m.again ? `<small> again</small>` : ""}</span>`).join("")
    + `<i class="cal-hl" style="top:${(PAD + H).toFixed(1)}px"></i>`;

  const placedById = new Map<string, Box>();
  const cols = ordered.map((track) => {
    const placed = columns(clip(track.blocks, win));
    const first = focusId(placed.map((p) => p.block), r.now);
    return `<div class="cal-track" role="group" aria-label="${esc(track.label || r.label || "Blocks")}" data-cal-track="${esc(track.id)}">${placed.map((p) => {
      const top = y(p.start);
      const height = drawnHeight(p, placed, y, r.minPx);
      const box = { top, height, left: (p.col / p.cols) * 100, width: (p.span / p.cols) * 100 };
      placedById.set(`${track.id}\u0000${p.block.id}`, box);
      return blockHTML(r, track, p.block, box, p, p.block.id === first);
    }).join("")}${placed.length ? "" : `<span class="cal-empty">${track.role === "actual" ? "Nothing logged" : track.role === "plan" ? "Nothing planned" : "Nothing here"}</span>`}</div>`;
  });

  // connectors from each planned block to what was done for it
  let gutter = "";
  if (compareOn) {
    const paths: string[] = [];
    for (const l of r.cmp!.links) {
      const pb = placedById.get(`${r.plan!.id}\u0000${l.plan.id}`);
      if (!pb) continue;
      for (const a of l.actual) {
        const ab = placedById.get(`${r.actual!.id}\u0000${a.id}`);
        if (!ab) continue;
        const y1 = pb.top + Math.min(13, pb.height / 2), y2 = ab.top + Math.min(13, ab.height / 2);
        const d = l.startDelta;
        const k = a !== l.actual[0] ? "more" : d > r.lateAfter ? "late" : d < -r.lateAfter ? "early" : "ok";
        paths.push(`<path class="p-${k}" data-cal-link="${esc(l.plan.id)}" d="M0 ${y1.toFixed(1)} C 12 ${y1.toFixed(1)}, 12 ${y2.toFixed(1)}, 24 ${y2.toFixed(1)}"/>`);
      }
    }
    gutter = `<svg class="cal-gut" width="24" height="${H + 2 * PAD}" viewBox="0 0 24 ${H + 2 * PAD}" aria-hidden="true">${paths.join("")}</svg>`;
  }

  const nowIn = r.now !== null && r.now >= win.start && r.now < win.end;
  const nowLine = nowIn ? `<div class="cal-now" style="top:${y(r.now!).toFixed(1)}px" aria-hidden="true"><span>${esc(clock(r.now!, r.tz).replace(/ [ap]m$/, ""))}</span></div>` : "";

  const template = compareOn ? "var(--cal-axis) minmax(0,1fr) 24px minmax(0,1fr)" : `var(--cal-axis) repeat(${ordered.length}, minmax(0,1fr))`;
  const heads = ordered.some((t) => t.label)
    ? `<div class="cal-heads" style="grid-template-columns:${template}" aria-hidden="true"><span></span>${ordered.map((t, i) => `${compareOn && i === 1 ? "<span></span>" : ""}<span>${esc(t.label)}</span>`).join("")}</div>` : "";
  const body = compareOn ? `${cols[0]}${gutter}${cols[1]}` : cols.join("");
  const summary = compareOn ? `<p class="cal-sum">${esc(compareSummary(r.cmp!, r.plan!.blocks, win, r.lateAfter))}</p>` : "";

  return `<div class="cal cal-day${compareOn ? " cal-compare" : ""}" role="group" aria-label="${esc(r.label || "Day")}" data-cal-view="day" data-cal-start="${win.start}" data-cal-end="${win.end}">
    ${zoneHTML(r, win.start + 12 * HOUR)}${summary}
    <div class="cal-scroll" style="max-height:${esc(r.height)}">
      ${heads}
      <div class="cal-grid" style="grid-template-columns:${template};height:${H + 2 * PAD}px">
        <div class="cal-lines" aria-hidden="true">${lines}</div>
        <div class="cal-axis" aria-hidden="true"></div>
        ${body}
        ${nowLine}
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- week

function weekHTML(r: Resolved): string {
  const days = weekDays(r.date, r.tz, r.hour, r.weekStart);
  const H = 24 * r.hourHeight;
  const PAD = 10;
  const today = r.now === null ? -1 : days.findIndex((d) => r.now! >= d.start && r.now! < d.end);
  const lines = Array.from({ length: 24 }, (_, i) => {
    const top = PAD + i * r.hourHeight;
    const h = (r.hour + i) % 24;
    const lab = `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "am" : "pm"}`;
    return `<i class="cal-hl" style="top:${top}px"></i>${i ? `<span class="cal-hlab" style="top:${top}px">${lab}</span>` : ""}`;
  }).join("") + `<i class="cal-hl" style="top:${PAD + H}px"></i>`;
  const heads = days.map((d, i) => {
    const { y, m, d: dd } = dateOfDay(d.start, r.tz);
    const dt = new Date(Date.UTC(y, m - 1, dd));
    const wd = dt.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });
    return `<span class="cal-dh${i === today ? " today" : ""}"><small>${wd}</small><b>${dd}</b></span>`;
  }).join("");
  const ordered = r.cmp && r.tracks.length === 2 ? [r.plan!, r.actual!] : r.tracks;
  const cols = days.map((d, i) => {
    const tracks = ordered.map((track) => {
      const pieces = clip(track.blocks, d);
      // wall-clock positions; lay out overlaps on those
      const fr = new Map(pieces.map((p) => [p, [wallFrac(p.start, d, r.tz, r.hour), wallFrac(p.end, d, r.tz, r.hour)] as const]));
      const asWall = pieces.map((p) => ({ ...p, start: fr.get(p)![0] * 1e9, end: Math.max(fr.get(p)![0], fr.get(p)![1]) * 1e9, orig: p }));
      const placed = columns(asWall);
      const first = focusId(pieces.map((p) => p.block), r.now);
      return `<div class="cal-track" role="group" aria-label="${esc(`${new Date(d.start).toLocaleDateString("en-US", { timeZone: r.tz, weekday: "long", month: "long", day: "numeric" })}${track.label ? `, ${track.label}` : ""}`)}" data-cal-track="${esc(track.id)}">${placed.map((p) => {
        const top = PAD + (p.start / 1e9) * H;
        const height = drawnHeight(p, placed, (t) => PAD + (t / 1e9) * H, r.minPx);
        return blockHTML(r, track, p.block, { top, height, left: (p.col / p.cols) * 100, width: (p.span / p.cols) * 100 }, p, i === today ? p.block.id === first : false);
      }).join("")}</div>`;
    }).join("");
    const nowLine = i === today ? `<div class="cal-now" style="top:${(PAD + wallFrac(r.now!, d, r.tz, r.hour) * H).toFixed(1)}px" aria-hidden="true"></div>` : "";
    return `<div class="cal-wd${i === today ? " today" : ""}${r.cmp && r.tracks.length === 2 ? " cal-pair" : ""}">${tracks}${nowLine}</div>`;
  }).join("");
  // with nothing focusable today, let the first block of the week take Tab
  let html = `<div class="cal cal-week" role="group" aria-label="${esc(r.label || "Week")}" data-cal-view="week" data-cal-start="${days[0].start}" data-cal-end="${days[6].end}">
    ${zoneHTML(r, days[3].start)}
    <div class="cal-scroll" style="max-height:${esc(r.height)}">
      <div class="cal-wgrid">
        <div class="cal-wheads" aria-hidden="true"><span class="cal-corner"></span>${heads}</div>
        <div class="cal-grid" style="height:${H + 2 * PAD}px">
          <div class="cal-lines" aria-hidden="true">${lines}</div>
          <div class="cal-axis" aria-hidden="true"></div>
          ${cols}
        </div>
      </div>
    </div>
  </div>`;
  if (r.interactive && !html.includes('tabindex="0"')) html = html.replace('tabindex="-1"', 'tabindex="0"');
  return html;
}

// ---------------------------------------------------------------- strip

function stripHTML(r: Resolved): string {
  const day = dayWindow(r.date, r.tz, r.hour);
  const all = r.tracks.flatMap((t) => t.blocks);
  const win = r.stripHours === "day" ? day : stripWindow(day, all, r.now, r.stripHours);
  const len = win.end - win.start;
  const x = (t: number) => ((t - win.start) / len) * 100;
  const hours = len / HOUR;
  const every = hours <= 8 ? 2 : hours <= 15 ? 3 : 6;
  const marks = hourMarks(win, r.tz, (t) => hourLabel(t, r.tz)).filter((m) => (wallOf(m.t, r.tz).h - r.hour + 24) % every === 0);
  const ticks = marks.map((m) => `<i style="left:${(m.frac * 100).toFixed(2)}%"></i>`).join("");
  const nowIn = r.now !== null && r.now >= win.start && r.now < win.end;
  const nowMark = nowIn ? `<i class="cal-snow" style="left:${x(r.now!).toFixed(2)}%"></i>` : "";
  const rows = r.tracks.map((track) => {
    const placed = columns(clip(track.blocks, win), 0);
    const first = focusId(placed.map((p) => p.block), r.now);
    const segs = placed.map((p) => {
      const box = { top: (p.col / p.cols) * 100, height: (1 / p.cols) * 100, left: x(p.start), width: Math.max(0.6, x(p.end) - x(p.start)) };
      const tone = toneOf(p.block.kind, r.tones);
      const c = safeColor(p.block.color);
      const missed = !!(r.cmp && track === r.plan && r.cmp.missed.includes(p.block));
      const link = r.cmp && track === r.actual ? r.cmp.byActual.get(p.block.id) : undefined;
      const late = !!(link && link.actual[0] === p.block && link.startDelta > r.lateAfter);
      const klass = ["cal-seg", `tone-${tone}`, `st-${cls(p.block.status)}`, `k-${cls(p.block.kind)}`, missed ? "cal-missed" : "", late ? "cal-late" : ""].filter(Boolean).join(" ");
      const style = `left:${box.left.toFixed(2)}%;width:${box.width.toFixed(2)}%;top:${box.top.toFixed(1)}%;height:${box.height.toFixed(1)}%${c ? `;--c:${c}` : ""}`;
      const attrs = `class="${klass}" style="${style}" data-cal-id="${esc(p.block.id)}" data-cal-track="${esc(track.id)}"`;
      return r.interactive
        ? `<button type="button" ${attrs} tabindex="${p.block.id === first ? 0 : -1}" aria-label="${esc(blockWords(p.block, r.tz, r, track))}"></button>`
        : `<span ${attrs}></span>`;
    }).join("");
    return `<div class="cal-srow">${track.label ? `<span class="cal-slab">${esc(track.label)}</span>` : ""}<div class="cal-sbar" role="group" aria-label="${esc(track.label || r.label || "Blocks")}">${ticks}${segs}${nowMark}</div></div>`;
  }).join("");
  const labels = marks.map((m) => `<span style="left:${(m.frac * 100).toFixed(2)}%">${esc(m.label)}</span>`).join("");
  const labelled = r.tracks.some((t) => t.label);
  const sr = r.interactive ? "" : `<span class="cal-sr">${esc(stripWords(r, win))}</span>`;
  return `<div class="cal cal-strip${labelled ? " labelled" : ""}" ${r.interactive ? `role="group" aria-label="${esc(r.label || "Today")}"` : ""} data-cal-view="strip" data-cal-start="${win.start}" data-cal-end="${win.end}">
    ${zoneHTML(r, win.start)}${sr}<div class="cal-srows"${r.interactive ? "" : ' aria-hidden="true"'}>${rows}<div class="cal-srow cal-sticks">${labelled ? `<span class="cal-slab"></span>` : ""}<div class="cal-stlabs">${labels}</div></div></div>
  </div>`;
}

function stripWords(r: Resolved, win: Win): string {
  const span = `${clock(win.start, r.tz)} to ${clock(win.end, r.tz)}`;
  const counts = r.tracks.map((t) => `${t.label ? `${t.label}: ` : ""}${clip(t.blocks, win).length} blocks`).join("; ");
  return `${r.label ? `${r.label}, ` : ""}${span}. ${counts}.`;
}

/** The calendar as an HTML string. */
export function calendarHTML(p: CalendarProps): string {
  const r = resolve(p);
  return r.view === "week" ? weekHTML(r) : r.view === "strip" ? stripHTML(r) : dayHTML(r);
}
