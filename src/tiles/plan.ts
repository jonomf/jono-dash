// Tile: Plan. The Backplan plan under way: current and next step, progress, a link into Backplan.
import { planStrip } from "../calendar/dash/tracks.ts";
import type { Block } from "../logic/block.ts";
import { activePlan, planView, STATUS_LABEL, type ViewStatus } from "../logic/plan.ts";
import { clock, dur, MIN, wallOf, zoneName } from "../time.ts";
import { esc, type Tile, type TileContext } from "./registry.ts";

export const BACKPLAN_URL = "https://jonomf.github.io/backplan-app/";

function when(b: Block, now: number, tz: string): string {
  if (b.start > now) {
    const m = Math.round((b.start - now) / MIN);
    return `${clock(b.start, tz)}${m <= 120 ? ` · in ${dur(b.start - now)}` : ""}`;
  }
  return `${clock(b.start, tz)}–${clock(b.end, tz)}`;
}

const chip = (s: string) => `<span class="st st-${esc(s)}">${esc(STATUS_LABEL[s as ViewStatus] ?? s)}</span>`;

export const planTile: Tile = {
  id: "plan",
  title: "Plan",
  blurb: "From Backplan",
  size: "normal",
  link: () => ({ href: BACKPLAN_URL, label: "Open Backplan" }),
  today: (ctx: TileContext) => {
    if (!ctx.connected) return `<p class="muted">Plans come from the Now hub. Connect it in Settings.</p>`;
    const plan = activePlan(ctx.records, ctx.now);
    if (!plan) return `<p class="muted">No plan under way. Start one in Backplan and it shows up here.</p>`;
    const v = planView(ctx.records, plan, ctx.now);
    const tz = plan.tz || ctx.tz;
    const sameDay = (a: number, b: number) => { const x = wallOf(a, tz), y = wallOf(b, tz); return x.y === y.y && x.m === y.m && x.d === y.d; };
    const zone = zoneName(plan.deadline, tz) !== zoneName(plan.deadline, ctx.tz) ? ` ${esc(zoneName(plan.deadline, tz))}` : "";
    const by = sameDay(plan.deadline, ctx.now)
      ? `by ${clock(plan.deadline, tz)}${zone}`
      : `by ${new Date(plan.deadline).toLocaleDateString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" })}, ${clock(plan.deadline, tz)}${zone}`;
    const pct = v.total ? Math.round((v.done / v.total) * 100) : 0;
    const step = (label: string, b: Block | null) => b
      ? `<div class="step"><span class="lbl">${label}</span><b>${esc(b.title)}</b><span class="muted">${when(b, ctx.now, tz)}</span>${chip(b.status)}</div>`
      : "";
    const late = v.late
      ? `<p class="late">${v.late.kind === "over" ? `“${esc(v.late.block.title)}” ran ${dur(v.late.min * MIN)} over`
        : v.late.kind === "paused" ? `“${esc(v.late.block.title)}” is paused, ${dur(v.late.min * MIN)} past its end`
        : `“${esc(v.late.block.title)}” was due ${dur(v.late.min * MIN)} ago`}</p>` : "";
    const upcoming = v.blocks.filter((b) => b.end > ctx.now && b !== v.current && b !== v.next && b.kind !== "buffer").slice(0, 4);
    return `<div class="plan-head"><b class="pname">${esc(plan.name)}</b><span class="muted">${by}</span></div>
      <div class="prog"><span class="trk"><i class="fill" style="width:${pct}%"></i></span><span class="val">${v.done} of ${v.total} steps</span></div>
      ${planStrip(ctx.records, plan, ctx.now, tz, ctx.tz)}
      ${late}
      ${step("Now", v.current)}
      ${step("Next", v.next)}
      ${!v.current && !v.next ? `<p class="muted">Every step is done.</p>` : ""}
      ${upcoming.length ? `<h3>Later</h3><ul class="list">${upcoming.map((b) => `<li><span class="when">${clock(b.start, tz)}</span><span class="what">${esc(b.title)}</span><span class="len">${dur(b.end - b.start)}</span></li>`).join("")}</ul>` : ""}`;
  },
};
