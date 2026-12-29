// Tile: Now. What's on and since when, today's time by group, the last few entries. Read-only.
import { storyStrip } from "../calendar/dash/story-view.ts";
import { nowStrip, TIMELINE_PAGE } from "../calendar/dash/tracks.ts";
import { nowOn, recent, today } from "../logic/now.ts";
import { story } from "../logic/story.ts";
import { clock, dur } from "../time.ts";
import { esc, type Tile, type TileContext } from "./registry.ts";

export function bars(groups: { group: string; ms: number; color?: string }[], total: number): string {
  if (!groups.length) return `<p class="muted">Nothing logged yet today.</p>`;
  const max = Math.max(...groups.map((g) => g.ms), 1);
  return `<div class="bars">${groups.map((g) => `
    <span class="lab"><i class="dot" style="${g.color ? `background:${esc(g.color)}` : ""}"></i>${esc(g.group)}</span>
    <span class="trk"><i class="fill" style="width:${Math.max(2, Math.round((g.ms / max) * 100))}%"></i></span>
    <span class="val">${dur(g.ms)}</span>`).join("")}</div>${total ? "" : ""}`;
}

export const nowTile: Tile = {
  id: "now",
  title: "Now",
  blurb: "What you're on, and where today went",
  size: "normal",
  link: (ctx) => (ctx.sheetUrl ? { href: ctx.sheetUrl, label: "Open the log sheet" } : null),
  today: (ctx: TileContext) => {
    if (!ctx.connected) return `<p class="muted">Connect the Now hub in Settings to see what's on.</p><button class="btn" data-open-settings>Settings</button>`;
    const on = nowOn(ctx.records, ctx.now);
    const t = today(ctx.records, ctx.now, ctx.tz);
    const last = recent(ctx.records, ctx.now, 5);
    const head = on
      ? `<div class="on"><span class="em" aria-hidden="true">${esc(on.block.emoji || "•")}</span><div><b>${esc(on.block.title)}</b>
         <span>since ${clock(on.block.start, ctx.tz)} · ${dur(on.block.end - on.block.start)}</span></div></div>`
      : `<div class="on idle"><span class="em" aria-hidden="true">·</span><div><b>Nothing on</b><span>${last[0] ? `since ${clock(last[0].start, ctx.tz)}` : "No entries yet"}</span></div></div>`;
    return `${head}
      ${nowStrip(ctx.records, ctx.now, ctx.tz)}
      ${storyStrip(story(ctx.records, t.from, t.from + 86_400_000, ctx.now), ctx.tz, TIMELINE_PAGE)}
      <h3>Today <span class="muted">${dur(t.logged)} logged since ${clock(t.from, ctx.tz)}</span></h3>
      ${bars(t.groups, t.logged)}
      ${last.length ? `<h3>Last entries</h3><ul class="list">${last.map((b) => `
        <li><span class="when">${clock(b.start, ctx.tz)}</span><span class="what">${b.emoji ? `${esc(b.emoji)} ` : ""}${esc(b.title)}</span><span class="len">${b.status === "running" ? "on" : dur(b.end - b.start)}</span></li>`).join("")}</ul>` : ""}`;
  },
};
