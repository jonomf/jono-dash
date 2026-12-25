// The doing ring on screen: "What are you doing?", a flick (mouse or trackpad) or a key, then gone.
// Used three ways: the laptop app's small ring window (ring.html), the same page in a browser, and
// an overlay on the dashboard. What's on it and what a pick writes: src/logic/ring.ts and doing.ts.
//
// Mouse and trackpad: move into the middle and flick out (no click needed), press and drag, or
// click a bubble. Rings after the first open in the same place, and a flick there is measured from
// where the pointer was when that ring opened, so a stroke can go on into a group in one movement.
// Keys: arrows (two together for a diagonal), the number pad as laid out (8 up), a first letter,
// Enter or Space for the planned step, Backspace back, Esc back or close. Faces: 1 to 5 too.
import "./ring.css";
import type { HubClient } from "../hub/client.ts";
import { answer } from "../logic/doing.ts";
import { angle, arrowsSlot, buildRing, DIRECTIONS, feelSlots, keySlot, letterSlots, sector, UP_SLOT, type Pick, type Ring, type Slot } from "../logic/ring.ts";
import { esc } from "../tiles/registry.ts";
import { clock, localZone } from "../time.ts";

/** Movement that counts as a direction, and how far a flick goes before it picks. */
const DEAD = 16;
const PICK = 92;
/** The middle: moving into it arms the hover flick. */
const HUB_R = 74;
/** The faces close by themselves after this long untouched (as on the phone). */
const FEEL_MS = 4000;
const SHOW_DONE_MS = 900;
/** Two arrows pressed within this make a diagonal. */
const CHORD_MS = 90;

type Phase = "doing" | "feel" | "note" | "done" | "closed";
interface Level { title: string; slots: (Slot | null)[] }
interface P { x: number; y: number }

export interface RingOptions {
  hub: HubClient;
  /** the page is only the ring (the app's ring window, or ring.html) */
  standalone: boolean;
  onClose: () => void;
  now?: () => number;
}

function uid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function face(n: number): string {
  const bend = (n - 3) * 2.2;
  return `<svg class="face" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle class="eye" cx="8.4" cy="10" r="1.1"/><circle class="eye" cx="15.6" cy="10" r="1.1"/>` +
    `<path d="M7.6 ${15.6 - bend * 0.5} Q12 ${15.6 + bend * 1.3} 16.4 ${15.6 - bend * 0.5}"/></svg>`;
}

/** A slot's words with the letter that picks it underlined (Up: the step's own first letter). */
function mnemonic(s: Slot): string {
  if (s.glyph.startsWith("face:")) return esc(s.label);
  const m = s.up ? /^(Start early: |Start |Done: |Back to )?(.*)$/s.exec(s.label)! : ["", "", s.label];
  const [pre, rest] = [m[1] ?? "", m[2]];
  if (!rest) return esc(s.label);
  return `${esc(pre)}<u>${esc(rest.slice(0, 1))}</u>${esc(rest.slice(1))}`;
}

export class RingView {
  readonly el: HTMLElement;
  private o: RingOptions;
  private now: () => number;
  private ring!: Ring;
  private phase: Phase = "closed";
  private levels: Level[] = [];
  private hl: number | null = null;
  /** where the current stroke is measured from; null until the pointer arms it */
  private seg: P | null = null;
  private pressed = false;
  private moved = false;
  private center: P = { x: 0, y: 0 };
  private said = "";
  private letterAt: { letter: string; list: number[]; i: number } | null = null;
  private held = new Set<string>();
  private chord: ReturnType<typeof setTimeout> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private touched = false;
  private unsub: (() => void) | null = null;

  constructor(host: HTMLElement, o: RingOptions) {
    this.o = o;
    this.now = o.now ?? Date.now;
    this.el = document.createElement("div");
    this.el.className = `ring ${o.standalone ? "standalone" : "overlay"}`;
    this.el.hidden = true;
    this.el.setAttribute("role", "dialog");
    this.el.setAttribute("aria-label", "What are you doing?");
    host.append(this.el);
    this.el.addEventListener("pointerdown", this.down);
    this.el.addEventListener("pointermove", this.move);
    this.el.addEventListener("pointerup", this.up);
    this.el.addEventListener("pointercancel", () => { this.pressed = false; });
    this.el.addEventListener("click", this.click);
  }

  get isOpen() { return this.phase !== "closed"; }

  /** Opens a fresh ring, centred at `at` (the overlay) or in the middle of the window. */
  open(at?: P) {
    this.clearTimer();
    this.ring = buildRing(this.o.hub.view().records, this.now());
    this.levels = [{ title: "What are you doing?", slots: this.ring.slots }];
    this.phase = "doing";
    this.hl = null;
    this.seg = null;
    this.pressed = false;
    this.letterAt = null;
    this.said = "";
    this.touched = false;
    this.el.hidden = false;
    this.place(at);
    this.render();
    window.addEventListener("keydown", this.key, true);
    window.addEventListener("keyup", this.keyUp, true);
    // fresh data while it's open, but slots never move under a stroke already started
    this.unsub?.();
    this.unsub = this.o.hub.subscribe(() => {
      if (this.phase === "doing" && this.levels.length === 1 && this.hl === null && !this.touched) {
        this.ring = buildRing(this.o.hub.view().records, this.now());
        this.levels = [{ title: "What are you doing?", slots: this.ring.slots }];
        this.render();
      }
    });
    this.o.hub.sync();
    (this.el.querySelector(".disc") as HTMLElement | null)?.focus({ preventScroll: true });
  }

  close() {
    if (this.phase === "closed") return;
    this.clearTimer();
    this.phase = "closed";
    this.el.hidden = true;
    this.unsub?.();
    this.unsub = null;
    window.removeEventListener("keydown", this.key, true);
    window.removeEventListener("keyup", this.keyUp, true);
    this.o.onClose();
  }

  private clearTimer() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }

  /** The ring's middle on screen now (a window just shown may not have its size yet when it opens). */
  private mid(): P {
    const d = this.el.querySelector(".disc")?.getBoundingClientRect();
    return d && d.width ? { x: d.left + d.width / 2, y: d.top + d.height / 2 } : this.center;
  }

  private place(at?: P) {
    const w = window.innerWidth, h = window.innerHeight;
    if (this.o.standalone || !at) this.center = { x: w / 2, y: h / 2 };
    else {
      const r = Math.min(230, w / 2, h / 2);
      this.center = { x: Math.min(Math.max(at.x, r), w - r), y: Math.min(Math.max(at.y, r), h - r) };
    }
    // in the middle of the window unless told where: CSS keeps it there whatever the size becomes
    const middle = this.o.standalone || !at;
    this.el.style.setProperty("--cx", middle ? "50%" : `${this.center.x}px`);
    this.el.style.setProperty("--cy", middle ? "50%" : `${this.center.y}px`);
  }

  // ---------------------------------------------------------------- drawing

  private level() { return this.levels[this.levels.length - 1]; }

  private middle(): string {
    const tz = localZone();
    switch (this.phase) {
      case "note":
        return `<form class="note-form"><label for="ringNote">Note</label>
          <textarea id="ringNote" rows="3" placeholder="What's on your mind?"></textarea>
          <span class="hint">Enter saves · Esc cancels</span></form>`;
      case "done":
        return `<p class="said">${this.changed ? `<span class="tick" aria-hidden="true">✓</span>` : ""}${esc(this.said)}</p>`;
      case "feel":
        return `${this.said ? `<p class="said small">${this.changed ? `<span class="tick" aria-hidden="true">✓</span>` : ""}${esc(this.said)}</p>` : ""}<h2>How is it?</h2><p class="sub">Optional: a face, or 1–5 · Esc skips</p>`;
      default: {
        const lv = this.level();
        if (this.levels.length > 1) return `<h2>${esc(lv.title)}</h2><p class="sub">Esc or Backspace: back</p>`;
        const on = this.ring.on;
        const conn = this.o.hub.view().connected;
        const line = !conn ? `<span>Connect the hub in Settings first</span>`
          : on ? `<span>${on.emoji ? `${esc(on.emoji)} ` : ""}${esc(on.title || on.name)}</span><span class="nw">since ${esc(clock(on.since, tz))}</span>` : `<span>Nothing on</span>`;
        const v = this.o.hub.view();
        const wait = v.waiting && v.problem ? `<span class="wait">${v.waiting} waiting to sync</span>` : "";
        return `<h2>What are you doing?</h2><p class="sub">${line}</p>${wait}`;
      }
    }
  }

  private render() {
    const lv = this.phase === "feel" ? { title: "", slots: feelSlots() } : this.level();
    const showSlots = this.phase === "doing" || this.phase === "feel";
    const slots = showSlots ? lv.slots.map((s, i) => {
      if (!s) return "";
      const glyph = s.glyph.startsWith("face:") ? face(Number(s.glyph.slice(5))) : `<span class="g">${esc(s.glyph)}</span>`;
      const cls = ["slot", `d-${DIRECTIONS[i].toLowerCase()}`, s.up ? "up" : "", s.folder ? "folder" : "", this.hl === i ? "hl" : ""].filter(Boolean).join(" ");
      return `<button type="button" class="${cls}" data-i="${i}" style="--a:${i * 45}deg" aria-label="${esc(s.label)}${s.folder ? " (group)" : ""}">
        <span class="b">${glyph}${s.up && this.levels.length === 1 ? `<kbd class="enter" aria-hidden="true">Enter</kbd>` : ""}</span><span class="l">${mnemonic(s)}</span></button>`;
    }).join("") : "";
    this.el.innerHTML = `${this.o.standalone ? "" : `<div class="shade" data-close></div>`}
      <div class="disc ${this.phase}" tabindex="-1">
        <div class="mid">${this.middle()}</div>
        ${slots}
      </div>`;
    if (this.phase === "note") {
      const ta = this.el.querySelector("textarea")!;
      ta.focus();
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); this.saveNote(ta.value); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); this.close(); }
      });
    }
  }

  private setHl(i: number | null) {
    if (i === this.hl) return;
    this.hl = i;
    this.el.querySelectorAll<HTMLElement>(".slot").forEach((b) => b.classList.toggle("hl", Number(b.dataset.i) === i));
  }

  // ---------------------------------------------------------------- picking

  private slots(): (Slot | null)[] { return this.phase === "feel" ? feelSlots() : this.level().slots; }

  /** `i` was chosen; `at`: where the pointer is (a group's ring measures its strokes from there). */
  private choose(i: number, at: P | null) {
    const s = this.slots()[i];
    if (!s || !(this.phase === "doing" || this.phase === "feel")) return;
    this.touched = true;
    this.letterAt = null;
    if (s.folder) {
      this.levels.push({ title: s.label, slots: s.folder });
      this.hl = null;
      this.seg = at;
      this.render();
      return;
    }
    if (s.answer) this.pick(s.answer, at);
  }

  private ids() {
    const dev = this.o.hub.device();
    return { entry: () => `${dev}:e:${uid()}`, moment: () => `${dev}:n:${uid()}` };
  }

  /** Whether the last answer changed anything (the tick shows only then). */
  private changed = false;

  private write(p: Pick): string {
    const d = answer(this.o.hub.view().records, p, this.now(), this.ids());
    this.changed = d.out.length > 0;
    if (this.changed) {
      this.o.hub.record(d.out);
      this.o.hub.sync();
    }
    return d.said;
  }

  private pick(p: Pick, at: P | null) {
    if (p.pick === "NOTE") { this.phase = "note"; this.render(); return; }
    this.said = this.write(p);
    if (p.pick === "FEEL") { this.finish(); return; }
    // the optional feeling ring, in the same place, for a few seconds. A flick that runs on
    // doesn't pick a face: it's armed again from the middle, a press, a click or a key.
    void at;
    this.phase = "feel";
    this.hl = null;
    this.seg = null;
    this.render();
    this.armFeelTimer();
  }

  private armFeelTimer() {
    this.clearTimer();
    this.timer = setTimeout(() => this.close(), FEEL_MS);
  }

  private saveNote(text: string) {
    if (!text.trim()) { this.close(); return; }
    this.said = this.write({ pick: "NOTE", text });
    this.finish();
  }

  private finish() {
    this.phase = "done";
    this.render();
    this.clearTimer();
    this.timer = setTimeout(() => this.close(), SHOW_DONE_MS);
  }

  private back() {
    if (this.phase === "doing" && this.levels.length > 1) {
      this.levels.pop();
      this.hl = null;
      this.seg = null;
      this.render();
    } else this.close();
  }

  // ---------------------------------------------------------------- pointer

  private pos(e: PointerEvent): P { return { x: e.clientX, y: e.clientY }; }
  private dist(a: P, b: P) { return Math.hypot(b.x - a.x, b.y - a.y); }

  private down = (e: PointerEvent) => {
    if (!(this.phase === "doing" || this.phase === "feel")) return;
    this.pressed = true;
    this.moved = false;
    this.seg = this.pos(e);
    if (this.phase === "feel") this.armFeelTimer();
  };

  private move = (e: PointerEvent) => {
    if (!(this.phase === "doing" || this.phase === "feel")) return;
    const p = this.pos(e);
    if (!this.seg) {
      // the hover flick is armed by moving into the middle
      if (this.dist(this.mid(), p) <= HUB_R) this.seg = p;
      return;
    }
    const d = this.dist(this.seg, p);
    if (d <= DEAD) { if (!this.pressed) this.setHl(null); return; }
    this.moved = true;
    if (this.phase === "feel") this.armFeelTimer();
    const i = sector(angle(this.seg.x, this.seg.y, p.x, p.y));
    this.setHl(this.slots()[i] ? i : null);
    if (d >= PICK && this.hl !== null) { this.pressed = false; this.choose(this.hl, p); }
  };

  private up = (e: PointerEvent) => {
    const was = this.pressed;
    this.pressed = false;
    if (!was || !this.moved || this.hl === null) return;
    e.preventDefault();
    this.choose(this.hl, this.pos(e));
  };

  private click = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-close]")) { this.close(); return; }
    if (this.moved) { this.moved = false; return; }
    const b = t.closest<HTMLElement>(".slot");
    if (b) this.choose(Number(b.dataset.i), null);
  };

  // ---------------------------------------------------------------- keys

  private key = (e: KeyboardEvent) => {
    if (this.phase === "closed" || this.phase === "note") return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const live = this.phase === "doing" || this.phase === "feel";
    if (this.phase === "feel") this.armFeelTimer();
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === "Escape") { stop(); this.back(); return; }
    if (!live) return;
    if (e.key === "Backspace") { stop(); this.back(); return; }
    if (e.code.startsWith("Arrow")) {
      stop();
      this.held.add(e.code);
      const diag = arrowsSlot(this.held);
      if (diag !== null) { if (this.chord) clearTimeout(this.chord); this.chord = null; this.keyPick(diag); return; }
      if (!this.chord) this.chord = setTimeout(() => { this.chord = null; const i = keySlot(e.code); if (i !== null) this.keyPick(i); }, CHORD_MS);
      return;
    }
    const k = keySlot(e.code);
    if (k !== null) { stop(); this.keyPick(k); return; }
    if (this.phase === "feel" && /^Digit[1-5]$/.test(e.code)) { stop(); this.pick({ pick: "FEEL", feel: Number(e.code.slice(5)) }, null); return; }
    if (e.key === "Enter" || e.key === " ") {
      stop();
      if (this.hl !== null) this.choose(this.hl, null);
      else if (this.phase === "doing" && this.levels.length === 1 && this.slots()[UP_SLOT]) this.choose(UP_SLOT, null);
      return;
    }
    if (e.key.length === 1) {
      const list = letterSlots(this.slots(), e.key);
      if (!list.length) return;
      stop();
      if (list.length === 1) { this.choose(list[0], null); return; }
      // several: step through them, Enter picks
      const same = this.letterAt?.letter === e.key.toLowerCase();
      const i = same ? (this.letterAt!.i + 1) % list.length : 0;
      this.letterAt = { letter: e.key.toLowerCase(), list, i };
      this.setHl(list[i]);
    }
  };

  private keyUp = (e: KeyboardEvent) => { this.held.delete(e.code); };

  private keyPick(i: number) {
    this.held.clear();
    if (this.slots()[i]) this.choose(i, null);
  }
}
