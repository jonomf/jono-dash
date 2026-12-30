// His photos: small prints on a shelf or in the timeline, and one opened up.
import type { Shot } from "../../logic/photos.ts";
import { clock } from "../zone.ts";
import { esc } from "../render.ts";

export function prints(shots: Shot[], tz: string): string {
  return shots.map((s) => {
    const wide = Math.min(1.8, Math.max(0.6, s.w / s.h));
    return `<button type="button" class="print" data-shot="${esc(s.id)}" style="--w:${wide.toFixed(3)}" aria-label="${esc(`Photo, ${clock(s.ts, tz)}${s.words ? `: ${s.words}` : ""}`)}"><img src="${esc(s.src)}" alt=""></button>`;
  }).join("");
}

export function openedHTML(s: Shot, tz: string): string {
  return `<img src="${esc(s.src)}" alt="${esc(s.words || "Photo")}" width="${s.w}" height="${s.h}">
    <p>${s.words ? `${esc(s.words)}<br>` : ""}<span class="when">${clock(s.ts, tz)}</span></p>
    <div class="row"><button class="btn primary" type="button" data-close>Close</button>${s.full ? `<a class="btn" href="${esc(s.full)}" target="_blank" rel="noopener">Full photo</a>` : ""}<button class="btn" type="button" data-off="${esc(s.id)}">Take it off</button></div>
    <p class="fine" role="status">${s.full ? "" : "The full photo isn’t in your Drive yet."}</p>`;
}
