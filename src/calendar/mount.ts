// The calendar on a page: mount(el, props) draws it and wires taps, keys, hover links and the
// scroll to now. No framework; a React wrapper only needs to call mount / update / destroy.
import type { CalBlock, Link, Track } from "./layout.ts";
import { calendarHTML, resolve, type CalendarProps } from "./render.ts";

export interface SelectInfo {
  track: Track;
  /** the planned/actual pairing this block belongs to, when comparing */
  link: Link | null;
  /** the element tapped */
  el: HTMLElement;
}

export interface MountProps extends CalendarProps {
  /** a block was tapped, clicked, or chosen with Enter / Space */
  onSelect?: (block: CalBlock, info: SelectInfo) => void;
  /** scroll so the now-line (else the first block) is in view when drawn or when the day changes. Default true */
  scrollToNow?: boolean;
  /** move the now-line every minute on its own (uses the clock, ignoring `now`) */
  live?: boolean;
}

export interface CalendarHandle {
  /** change some props and redraw (keeps the scroll position unless the day changed) */
  update(next: Partial<MountProps>): void;
  destroy(): void;
  /** the root element */
  readonly el: HTMLElement;
}

const coarse = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

export function mount(el: HTMLElement, initial: MountProps): CalendarHandle {
  let props: MountProps = { ...initial };
  let lastKey = "";
  let timer: ReturnType<typeof setInterval> | null = null;

  const blockOf = (node: HTMLElement) => {
    const r = resolve(props);
    const track = r.tracks.find((t) => t.id === node.dataset.calTrack);
    const block = track?.blocks.find((b) => b.id === node.dataset.calId);
    if (!track || !block) return null;
    const link = r.cmp ? (track === r.actual ? r.cmp.byActual.get(block.id) : track === r.plan ? r.cmp.byPlan.get(block.id) : undefined) ?? null : null;
    return { track, block, link };
  };

  function draw() {
    const scroller = el.querySelector<HTMLElement>(".cal-scroll");
    const keep = scroller ? { top: scroller.scrollTop, left: scroller.scrollLeft } : null;
    const focused = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>("[data-cal-id]");
    const refocus = focused && el.contains(focused) ? [focused.dataset.calTrack, focused.dataset.calId] : null;
    const html = calendarHTML({ minBlockHeight: coarse() ? 28 : 20, hourHeight: props.view === "week" ? 40 : coarse() ? 88 : 64, ...props, now: props.live || props.now === undefined ? Date.now() : props.now });
    el.innerHTML = html;
    const root = el.firstElementChild as HTMLElement;
    // scroll again when the day changes, or when the first blocks arrive (e.g. after a sync)
    const key = `${root.dataset.calView}:${root.dataset.calStart}:${!!el.querySelector(".cal-now, .cal-b")}`;
    const s = el.querySelector<HTMLElement>(".cal-scroll");
    if (s && keep && key === lastKey) { s.scrollTop = keep.top; s.scrollLeft = keep.left; }
    else if (s && props.scrollToNow !== false) scrollToNow(s);
    lastKey = key;
    if (refocus) el.querySelector<HTMLElement>(`[data-cal-track="${CSS.escape(refocus[0]!)}"][data-cal-id="${CSS.escape(refocus[1]!)}"]`)?.focus({ preventScroll: true });
  }

  function scrollToNow(s: HTMLElement) {
    const top = (n: HTMLElement) => n.getBoundingClientRect().top;
    const target = s.querySelector<HTMLElement>(".cal-now")
      ?? [...s.querySelectorAll<HTMLElement>(".cal-b")].reduce<HTMLElement | null>((a, n) => (!a || top(n) < top(a) ? n : a), null);
    if (!target) return;
    const at = top(target) - s.getBoundingClientRect().top + s.scrollTop;
    s.scrollTop = Math.max(0, at - (target.classList.contains("cal-now") ? s.clientHeight / 3 : 48));
  }

  const onClick = (e: MouseEvent) => {
    const node = (e.target as HTMLElement).closest<HTMLElement>("[data-cal-id]");
    if (!node || !el.contains(node) || !props.onSelect) return;
    const found = blockOf(node);
    if (found) props.onSelect(found.block, { track: found.track, link: found.link, el: node });
  };

  // roving focus: arrows move within a track (up/down) and across tracks (left/right)
  const onKey = (e: KeyboardEvent) => {
    const node = (e.target as HTMLElement).closest<HTMLElement>("[data-cal-id]");
    if (!node || !el.contains(node)) return;
    const strip = !!node.closest(".cal-strip");
    const all = [...el.querySelectorAll<HTMLElement>("button[data-cal-id]")];
    const sameTrack = (n: HTMLElement) => n.dataset.calTrack === node.dataset.calTrack && n.closest(".cal-wd") === node.closest(".cal-wd");
    const pos = (n: HTMLElement) => (strip ? parseFloat(n.style.left) : parseFloat(n.style.top));
    const mine = all.filter(sameTrack).sort((a, b) => pos(a) - pos(b));
    const i = mine.indexOf(node);
    const [prevKey, nextKey, sideA, sideB] = strip ? ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"] : ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    let to: HTMLElement | undefined;
    if (e.key === prevKey) to = mine[i - 1];
    else if (e.key === nextKey) to = mine[i + 1];
    else if (e.key === "Home") to = mine[0];
    else if (e.key === "End") to = mine.at(-1);
    else if (e.key === sideA || e.key === sideB) {
      // the other tracks (and, in a week, the other days) in reading order
      const groups: HTMLElement[][] = [];
      for (const n of all) {
        const g = groups.find((x) => x[0].dataset.calTrack === n.dataset.calTrack && x[0].closest(".cal-wd") === n.closest(".cal-wd"));
        if (g) g.push(n); else groups.push([n]);
      }
      const gi = groups.findIndex((g) => g.includes(node));
      const other = groups[gi + (e.key === sideA ? -1 : 1)];
      if (other) {
        const linked = node.dataset.calLink && other.find((n) => n.dataset.calLink === node.dataset.calLink);
        to = linked || other.reduce((best, n) => (Math.abs(pos(n) - pos(node)) < Math.abs(pos(best) - pos(node)) ? n : best), other[0]);
      }
    } else return;
    e.preventDefault();
    if (!to) return;
    for (const n of all) n.tabIndex = -1;
    to.tabIndex = 0;
    to.focus();
  };

  // hovering or focusing a block lights up its planned/actual partner and the line between
  const light = (node: HTMLElement | null) => {
    for (const n of el.querySelectorAll(".cal-hi")) n.classList.remove("cal-hi");
    const id = node?.dataset.calLink;
    if (!id) return;
    for (const n of el.querySelectorAll(`[data-cal-link="${CSS.escape(id)}"]`)) n.classList.add("cal-hi");
  };
  const onOver = (e: Event) => light((e.target as HTMLElement).closest<HTMLElement>("[data-cal-link]"));
  const onOut = () => light(null);

  el.addEventListener("click", onClick);
  el.addEventListener("keydown", onKey);
  el.addEventListener("pointerover", onOver);
  el.addEventListener("focusin", onOver);
  el.addEventListener("pointerleave", onOut);
  el.addEventListener("focusout", onOut);

  const setLive = () => {
    if (timer) { clearInterval(timer); timer = null; }
    if (props.live) timer = setInterval(draw, 60_000);
  };

  draw();
  setLive();

  return {
    el,
    update(next) {
      props = { ...props, ...next };
      draw();
      setLive();
    },
    destroy() {
      if (timer) clearInterval(timer);
      el.removeEventListener("click", onClick);
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("pointerover", onOver);
      el.removeEventListener("focusin", onOver);
      el.removeEventListener("pointerleave", onOut);
      el.removeEventListener("focusout", onOut);
      el.innerHTML = "";
    },
  };
}
