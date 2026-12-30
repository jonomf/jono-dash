// Flick on the web: the habit bar, the five zones, and their rings, in the same places and with the same
// movements as the phone's widget. Press on a zone and swipe (mouse, pen or finger), or click it and pick.
// What's shown and written: src/logic/flick.ts. How a stroke is read: src/logic/stroke.ts.
import "../ring/ring.css";
import "./flick.css";
import type { HubClient } from "../hub/client.ts";
import { MomSheet, momUrlProblem } from "../hub/mom.ts";
import { answer, type Out } from "../logic/doing.ts";
import { readThings, thingRecords } from "../logic/docs.ts";
import {
  actChoices, appsText, appsWheel, askWhich, badLines, CENTRE, dayArcs, DAY_TALL, editEntry, eventRec, feelWheel, habitDoc, habits, habitsText, length, linkChoices,
  mediaWheel, momDone, momSays, momSend, momSetup, momWheel, nowSays, nowWheel, PLAYERS, scene, short, textDoc, TILE_AT, TILE_SIDE, tileAt, titlesOf, undo, ZONE_NAMES, zoneAt,
  type Do, type FItem, type FItems, type MomItem, type Placed, type Scene, type Zone,
} from "../logic/flick.ts";
import { placeGlyph, placeShort } from "../logic/places.ts";
import { arrowsSlot, DIRECTIONS, keySlot, latestEntry, letterSlots, type Pick, type Slot } from "../logic/ring.ts";
import { at, names, Stroke, type P } from "../logic/stroke.ts";
import { hue, initials, type Thing } from "../logic/story.ts";
import { esc } from "../tiles/registry.ts";
import { clock, localZone } from "../time.ts";

const ALONE = "jonodash:flick:alone";
const MOM_EVERY = 5 * 60_000;
const TOAST_MS = 8000;
const CHORD_MS = 90;
const STALE_MS = 6 * 3_600_000;
const n = (x: number) => (Math.round(x * 1e4) / 100).toString();
/** A length that's a part of the square's side. */
const u = (x: number) => `calc(var(--u) * ${n(x)})`;
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const hex = () => crypto.randomUUID();

function face(k: number | null): string {
  const bend = ((k ?? 3) - 3) * 2.2;
  return `<svg class="face" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle class="eye" cx="8.4" cy="10" r="1.1"/><circle class="eye" cx="15.6" cy="10" r="1.1"/>${k === null ? "" : `<path d="M7.6 ${15.6 - bend * 0.5} Q12 ${15.6 + bend * 1.3} 16.4 ${15.6 - bend * 0.5}"/>`}</svg>`;
}
const glyph = (g: string) => (g.startsWith("face:") ? face(Number(g.slice(5))) : `<span class="g${/^[\p{L}\p{N}]/u.test(g) ? " txt" : ""}">${esc(g)}</span>`);
const symbol = (t: Thing) => t.emoji || [...t.name][0]?.toUpperCase() || "•";
const avatar = (p: Thing, more = "") => (p.photo ? `<i class="av pic" ${more}><img src="${esc(p.photo)}" alt=""></i>` : p.emoji ? `<i class="av em" ${more}>${esc(p.emoji)}</i>` : `<i class="av" style="--h:${hue(p.name)}" ${more}>${esc(initials(p.name))}</i>`);

export interface FlickOptions { hub: HubClient; /** opens the hub's settings */ connect: () => void }

export class FlickView {
  readonly mom = new MomSheet({ getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v), removeItem: (k) => localStorage.removeItem(k) }, (a, b) => fetch(a, b));
  private o: FlickOptions;
  private host: HTMLElement;
  private pad: HTMLElement;
  private art: HTMLElement;
  private bar: HTMLElement;
  private ring: HTMLElement;
  private dlg: HTMLDialogElement;
  private toastEl: HTMLElement;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private zone: Zone = "now";
  private items: FItems = [];
  /** the folder whose ring is open */
  private path: number[] = [];
  private stroke: Stroke<Do> | null = null;
  private pointer = -1;
  private ticking: ReturnType<typeof setInterval> | undefined;
  private hl = -1;
  private held = new Set<string>();
  private chord: ReturnType<typeof setTimeout> | null = null;
  private from: HTMLElement | null = null;
  private momRead = 0;

  constructor(host: HTMLElement, o: FlickOptions) {
    this.o = o;
    this.host = host;
    host.classList.add("flick");
    host.innerHTML = `<div class="fbar" role="group" aria-label="Today's habits"></div>
      <div class="fpad"><div class="fart"></div>${(["media", "feel", "mom", "now", "apps"] as Zone[]).map((z) => `<button type="button" class="fz z-${z}" data-z="${z}"></button>`).join("")}</div>`;
    this.bar = host.querySelector(".fbar")!;
    this.pad = host.querySelector(".fpad")!;
    this.art = host.querySelector(".fart")!;
    this.ring = document.createElement("div");
    this.ring.className = "ring overlay fring";
    this.ring.hidden = true;
    this.ring.setAttribute("role", "dialog");
    this.dlg = document.createElement("dialog");
    this.dlg.className = "fdlg";
    this.toastEl = document.createElement("div");
    this.toastEl.className = "ftoast";
    this.toastEl.setAttribute("role", "status");
    this.toastEl.hidden = true;
    document.body.append(this.ring, this.dlg, this.toastEl);

    this.pad.addEventListener("pointerdown", this.padDown);
    this.pad.addEventListener("click", (e) => {
      // the keyboard's Enter on a zone (a pointer's clicks are strokes already)
      const z = (e.target as HTMLElement).closest<HTMLElement>("[data-z]");
      if (z && e.detail === 0) this.openZone(z.dataset.z as Zone);
    });
    this.pad.addEventListener("contextmenu", (e) => e.preventDefault());
    this.ring.addEventListener("pointerdown", this.ringDown);
    this.ring.addEventListener("click", (e) => {
      const s = (e.target as HTMLElement).closest<HTMLElement>(".slot");
      if (s && e.detail === 0) this.choose(Number(s.dataset.i));
    });
    this.bar.addEventListener("click", this.habitClick);
    window.addEventListener("keydown", this.key, true);
    window.addEventListener("keyup", (e) => this.held.delete(e.code), true);
    this.mom.subscribe(() => this.draw());
    const read = () => { if (document.visibilityState === "visible" && Date.now() - this.momRead > MOM_EVERY - 1000) this.readMom(); };
    document.addEventListener("visibilitychange", read);
    setInterval(read, 60_000);
    read();
  }

  private readMom() { this.momRead = Date.now(); return this.mom.refresh(); }
  private records() { return this.o.hub.view().records; }
  get isOpen() { return !this.ring.hidden || this.dlg.open; }

  // ---------------------------------------------------------------- the zones

  /** Draws the bar and the zones. Safe at any time: a stroke under way isn't touched. */
  draw() {
    const now = Date.now(), tz = localZone(), r = this.records();
    const list = habits(r, now, tz);
    const bar = list.map((h) => `<div class="fh${h.done ? " done" : ""}"><button type="button" class="fho" data-open="${esc(h.key)}" title="Open ${esc(h.label)}"><span class="hg">${esc(h.glyph)}</span><span class="hn">${esc(h.label)}</span></button>
      <button type="button" class="fht" data-tick="${esc(h.key)}" aria-pressed="${h.done}" aria-label="${esc(h.label)} done today"><i>✓</i></button></div>`).join("");
    if (this.bar.innerHTML !== bar) {
      const a = document.activeElement as HTMLElement | null, key = a && this.bar.contains(a) ? (a.dataset.tick ? "tick" : "open") : null, was = key && a!.dataset[key];
      this.bar.innerHTML = bar;
      if (key && was) this.bar.querySelector<HTMLElement>(`[data-${key}="${CSS.escape(was)}"]`)?.focus({ preventScroll: true });
    }
    this.bar.hidden = !list.length;

    const s = scene(r, now, tz);
    this.art.innerHTML = this.lines() + this.mediaArt() + this.feelArt(s, now, tz) + this.momArt(now, tz) + this.nowArt(s, now) + this.appsArt();
    const m = momSays(momSetup(r), this.mom.status(), now, tz, (t) => clock(t, tz));
    const says: Record<Zone, string> = {
      now: nowSays(s, now).join(", "), feel: s.mood ? `${s.mood.name}, ${short(now - s.mood.at)}` : "nothing noted", mom: this.mom.address() ? [m.title, m.line].filter(Boolean).join(", ") : "not connected",
      media: PLAYERS.map((p) => p.label).join(", "), apps: "open one",
    };
    this.pad.querySelectorAll<HTMLElement>(".fz").forEach((b) => { const z = b.dataset.z as Zone; b.setAttribute("aria-label", `${ZONE_NAMES[z]}: ${says[z]}`); });
  }

  private lines() {
    const r = CENTRE * 100, a = 50 - r, b = 50 + r;
    return `<svg class="fl" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 1V${a}M50 ${b}V99M1 50H${a}M${b} 50H99"/><circle cx="50" cy="50" r="${r}"/></svg>`;
  }

  private mediaArt() {
    return PLAYERS.map((p) => { const [l, t] = TILE_AT[p.type]; return `<div class="ft t-${p.type}" style="left:${u(l)};top:${u(t)};width:${u(TILE_SIDE)};height:${u(TILE_SIDE)}"><span class="tg">${esc(p.apps[0].glyph)}</span><span class="tl">${esc(p.apps[0].label)}</span></div>`; }).join("");
  }

  private feelArt(s: Scene, now: number, tz: string) {
    const m = s.mood;
    const day = dayArcs(s.day, now).map((a) => {
      const p = (t: number) => `${n(0.5 + a.r * Math.sin(t))} ${n(0.5 - a.r * Math.cos(t))}`;
      const line = a.items.length > 1 ? `<svg class="fl" viewBox="0 0 100 100" aria-hidden="true"><path d="M${p(a.from)}A${n(a.r)} ${n(a.r)} 0 0 1 ${p(a.to)}"/></svg>` : "";
      return `${line}<span class="da" style="left:${u(0.512)};top:${u(0.5 - a.r)}">${esc(clock(a.at, tz).replace(/ [ap]m$/, ""))}</span>${a.items.map((i) => this.stretch(i, now)).join("")}`;
    }).join("");
    const tags = (m?.tags ?? []).filter((t) => t.emoji).slice(0, 3).map((t) => `<span>${esc(t.emoji)}</span>`).join("");
    return `<div class="ff${m && now - m.at > STALE_MS ? " old" : ""}"><div class="fr"><span class="tags">${tags}</span><span class="fe">${m?.emoji ? esc(m.emoji) : face(m?.face ?? null)}</span></div><b>${esc(m?.name || "How is it?")}</b>${m ? `<span>${short(now - m.at)}</span>` : ""}</div>${day}`;
  }

  private stretch({ d, x, y }: Placed, now: number) {
    const long = length(d, now), e = DAY_TALL * (d.event ? 0.56 : long < 20 * 60_000 ? 0.62 : long < 90 * 60_000 ? 0.72 : 0.84);
    return `<div class="st" style="left:${u(x)};top:${u(y)};--e:${u(e)}">${d.acts[1] ? `<i class="s2">${esc(symbol(d.acts[1]))}</i>` : ""}<i class="s1">${esc(symbol(d.acts[0]))}</i>${d.with.length ? `<span class="sw">${d.with.slice(0, 3).map((p) => avatar(p)).join("")}</span>` : ""}${d.feel ? `<i class="sf">${esc(d.feel)}</i>` : ""}${d.note ? `<i class="sn">…</i>` : ""}</div>`;
  }

  private momArt(now: number, tz: string) {
    const setup = momSetup(this.records()), st = this.mom.status();
    if (!this.mom.address() || !setup) return `<div class="fc c-mom"><div class="big">🌷</div><b>${esc(setup?.title ?? ZONE_NAMES.mom)}</b><span>${this.mom.address() ? "Her ring isn't loaded yet" : "Tap to connect"}</span></div>`;
    const m = momSays(setup, st, now, tz, (t) => clock(t, tz));
    const done = !!setup.pill && momDone(st, setup.pill, now, tz);
    const pill = setup.pill ? `<span class="cam${done ? " on" : ""}" role="img" aria-label="${done ? "Called today" : "Not called yet today"}"><svg viewBox="0 0 24 24"><rect x="3" y="7" width="12" height="10" rx="2.4"/><path d="M16.5 11 21 8v8l-4.5-3z"/></svg></span>` : "";
    return `<div class="fc c-mom"><div class="row">${`<div class="big">${esc(m.glyph)}</div>`}${pill}</div><b>${esc(m.title)}</b>${m.line ? `<span>${esc(m.line)}</span>` : ""}</div>`;
  }

  private nowArt(s: Scene, now: number) {
    if (!this.o.hub.view().connected) return `<div class="fc c-now"><div class="big">?</div><b>Now</b><span>Tap to connect the hub</span></div>`;
    const acts = s.on?.acts.length ? s.on.acts.slice(0, 3) : [{ name: "", emoji: s.on ? "•" : "○" }];
    const people = s.on?.with ?? [], shown = people.length > 4 ? people.slice(0, 3) : people;
    const who = people.length ? shown.map((p) => avatar(p, `title="${esc(p.name)}"`)).join("") + (people.length > shown.length ? `<i class="av em">+${people.length - shown.length}</i>` : "")
      : s.on && store.get(ALONE) === s.on.id ? `<i class="av none" title="Alone">✕</i>` : `<i class="av ask" title="Who's there?">?</i>`;
    const place = s.on?.place ?? s.lastPlace;
    const where = place ? `<span class="pl${s.on?.place ? "" : " faint"}" style="--h:${hue(place.name)}" title="${esc(place.name)}"><i>${esc(place.emoji || placeGlyph(place.name))}</i><em>${esc(placeShort(place.name))}</em></span>` : `<span class="pl ask"><i>?</i></span>`;
    const [what, ...rest] = nowSays(s, now);
    const waits = s.up?.phase === "CURRENT" || s.up?.phase === "LATE";
    return `<div class="fc c-now"><div class="big pile n${acts.length}">${acts.map((a) => `<i>${esc(symbol(a))}</i>`).join("")}</div><div class="who">${where}<span class="fs">${who}</span></div><b>${esc(what)}</b>${rest.map((x) => `<span${waits && x.startsWith("▸") ? ` class="due"` : ""}>${esc(x)}</span>`).join("")}</div>`;
  }

  private appsArt() {
    return `<div class="fa">${appsWheel(appsText(this.records())).map((s, i) => {
      const far = CENTRE * (i % 2 ? 0.73 : 0.6), a = (i * Math.PI) / 4, big = i % 2 ? 0.08 : 0.115;
      const pos = `left:${u(0.5 + far * Math.sin(a))};top:${u(0.5 - far * Math.cos(a))}`;
      if (!s) return `<i class="dot" style="${pos}"></i>`;
      const kids = s.folder?.filter((x): x is FItem => !!x).slice(0, 4);
      return `<span class="app${kids && kids.length > 1 ? " folder" : ""}" style="${pos};--e:${u(big)}">${kids && kids.length > 1 ? kids.map((k) => `<i>${esc(k.glyph)}</i>`).join("") : esc((kids?.[0] ?? s).glyph)}</span>`;
    }).join("")}<i class="dot mid" style="left:${u(0.5)};top:${u(0.5)}"></i></div>`;
  }

  // ---------------------------------------------------------------- strokes

  private wheel(z: Zone): FItems | null {
    const r = this.records(), now = Date.now(), tz = localZone();
    switch (z) {
      case "now": return this.o.hub.view().connected ? nowWheel(r, now) : null;
      case "feel": return this.o.hub.view().connected ? feelWheel() : null;
      case "media": return mediaWheel();
      case "apps": return appsWheel(appsText(r));
      case "mom": { const s = momSetup(r); return s && this.mom.address() ? momWheel(s, this.mom.status(), now, tz) : null; }
    }
  }
  /** A zone with no ring yet: what it needs. */
  private missing(z: Zone) { if (z === "mom") this.settings(); else this.o.connect(); }

  private begin(e: PointerEvent, stroke: Stroke<Do>, done: (p: P) => void) {
    e.preventDefault();
    this.stroke = stroke;
    this.pointer = e.pointerId;
    const move = (m: PointerEvent) => {
      if (m.pointerId !== this.pointer) return;
      // every point the browser saw, so that a fast turn isn't cut off
      const all = m.getCoalescedEvents?.() ?? [];
      for (const q of all.length ? all : [m]) if (stroke.move({ x: q.clientX, y: q.clientY }, q.timeStamp)) this.entered(stroke);
      this.aim(stroke);
    };
    const stop = (lift: PointerEvent | null) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      clearInterval(this.ticking);
      this.stroke = null;
      this.pointer = -1;
      if (lift) done({ x: lift.clientX, y: lift.clientY }); else this.close();
    };
    const up = (m: PointerEvent) => { if (m.pointerId === this.pointer) stop(m); };
    const cancel = (m: PointerEvent) => { if (m.pointerId === this.pointer) stop(null); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    clearInterval(this.ticking);
    this.ticking = setInterval(() => { if (stroke.tick(performance.now())) { this.entered(stroke); this.aim(stroke); } }, 60);
  }

  private padDown = (e: PointerEvent) => {
    if (e.button !== 0 || this.stroke || this.isOpen) return;
    const b = this.pad.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    const z = zoneAt(x, y), tile = z === "media" ? tileAt(x, y) : null, items = this.wheel(z);
    if (!items) { e.preventDefault(); this.pointer = e.pointerId; window.addEventListener("pointerup", () => { this.pointer = -1; this.missing(z); }, { once: true }); return; }
    this.from = this.pad.querySelector(`[data-z="${z}"]`);
    this.show(z, items, { x: e.clientX, y: e.clientY });
    const s = new Stroke<Do>(items, { x: e.clientX, y: e.clientY }, e.timeStamp);
    this.begin(e, s, (p) => {
      const r = s.up(p, performance.now());
      if (r.kind === "tap" && tile) { this.close(); this.openUrl(tile.apps[0].home, tile.apps[0].label); return; }
      this.finish(r);
    });
  };

  private ringDown = (e: PointerEvent) => {
    if (e.button !== 0 || this.stroke) return;
    const t = e.target as HTMLElement, slot = t.closest<HTMLElement>(".slot"), mid = t.closest(".mid"), disc = t.closest(".disc");
    const s = new Stroke<Do>(this.items, { x: e.clientX, y: e.clientY }, e.timeStamp, this.path);
    this.begin(e, s, (p) => {
      const r = s.up(p, performance.now());
      if (r.kind !== "tap") { this.finish(r); return; }
      if (slot) this.choose(Number(slot.dataset.i));
      else if (mid) this.middle();
      else if (!disc) this.close();
    });
  };

  private finish(r: ReturnType<Stroke<Do>["up"]>) {
    if (r.kind === "pick") this.run(r.item);
    else if (r.kind === "none") this.close();
    else { if (r.kind === "open") this.path = r.path; this.hl = -1; this.drawRing(); this.ring.querySelector<HTMLElement>(".disc")?.focus({ preventScroll: true }); }
  }

  private entered(s: Stroke<Do>) { this.path = s.path; this.hl = -1; this.drawRing(); navigator.vibrate?.(8); }
  /** Shows where the stroke points, and what letting go would do. */
  private aim(s: Stroke<Do>) {
    this.hl = s.hover;
    this.ring.querySelectorAll<HTMLElement>(".slot").forEach((b) => b.classList.toggle("hl", Number(b.dataset.i) === s.hover));
    const to = s.target(), sub = this.ring.querySelector(".mid");
    if (sub) sub.innerHTML = to?.item ? `<p class="aimed">${glyph(to.item.glyph)}</p><p class="sub">${esc(names(this.items, to.path).join(" › "))}</p>` : this.middleHTML();
  }

  // ---------------------------------------------------------------- a ring

  private openZone(z: Zone) {
    const items = this.wheel(z);
    if (!items) { this.missing(z); return; }
    this.from = this.pad.querySelector(`[data-z="${z}"]`);
    const b = this.pad.getBoundingClientRect();
    this.show(z, items, { x: b.left + b.width / 2, y: b.top + b.height / 2 });
    this.ring.querySelector<HTMLElement>(".disc")?.focus({ preventScroll: true });
  }

  private show(z: Zone, items: FItems, c: P) {
    this.zone = z;
    this.items = items;
    this.path = [];
    this.hl = -1;
    this.ring.hidden = false;
    this.ring.setAttribute("aria-label", ZONE_NAMES[z]);
    const w = window.innerWidth, h = window.innerHeight, r = Math.min(230, w / 2, h / 2);
    this.ring.style.setProperty("--cx", `${Math.min(Math.max(c.x, r), w - r)}px`);
    this.ring.style.setProperty("--cy", `${Math.min(Math.max(c.y, r), h - r)}px`);
    this.drawRing();
  }

  private close() {
    if (this.ring.hidden) return;
    const mine = this.ring.contains(document.activeElement);
    this.ring.hidden = true;
    if (mine) this.from?.focus({ preventScroll: true });
  }

  private middleHTML() {
    const name = names(this.items, this.path).at(-1);
    if (name) return `<h2>${esc(name)}</h2><p class="sub">Tap here to go back</p>`;
    const more = this.zone === "now" ? "Who, where and more" : this.zone === "feel" ? "The day so far" : "Close";
    return `<h2>${esc(ZONE_NAMES[this.zone])}</h2><p class="sub">${more}</p>`;
  }

  private drawRing() {
    const items = at(this.items, this.path) ?? [];
    this.ring.innerHTML = `<div class="shade"></div><div class="disc" tabindex="-1"><div class="mid" role="button">${this.middleHTML()}</div>${items.map((s, i) => !s ? "" :
      `<button type="button" class="slot d-${DIRECTIONS[i].toLowerCase()}${s.folder ? " folder" : ""}${this.hl === i ? " hl" : ""}" data-i="${i}" style="--a:${i * 45}deg" aria-label="${esc(s.label)}${s.folder ? " (group)" : ""}"><span class="b">${glyph(s.glyph)}</span><span class="l">${esc(s.label)}</span></button>`).join("")}</div>`;
  }

  /** The middle of a ring: back, or the zone's own full view (as on the phone). */
  private middle() {
    if (this.path.length) { this.back(); return; }
    this.close();
    if (this.zone === "now") this.details(); else if (this.zone === "feel") this.day();
  }
  private back() {
    if (!this.path.length) { this.close(); return; }
    this.path = this.path.slice(0, -1);
    this.hl = -1;
    this.drawRing();
    this.ring.querySelector<HTMLElement>(".disc")?.focus({ preventScroll: true });
  }

  private choose(i: number) {
    const s = at(this.items, this.path)?.[i];
    if (!s) return;
    if (s.folder) { this.path = [...this.path, i]; this.hl = -1; this.drawRing(); this.ring.querySelector<HTMLElement>(".disc")?.focus({ preventScroll: true }); }
    else this.run(s);
  }

  private key = (e: KeyboardEvent) => {
    if (this.ring.hidden || this.stroke || e.ctrlKey || e.altKey || e.metaKey) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    const items = at(this.items, this.path) ?? [];
    if (e.key === "Escape" || e.key === "Backspace") { stop(); this.back(); return; }
    if (e.code.startsWith("Arrow")) {
      stop();
      this.held.add(e.code);
      const d = arrowsSlot(this.held);
      if (this.chord) { clearTimeout(this.chord); this.chord = null; }
      const pick = (i: number | null) => { this.held.clear(); if (i !== null) this.choose(i); };
      if (d !== null) pick(d); else this.chord = setTimeout(() => { this.chord = null; pick(keySlot(e.code)); }, CHORD_MS);
      return;
    }
    const k = keySlot(e.code);
    if (k !== null) { stop(); this.choose(k); return; }
    if (this.zone === "feel" && /^Digit[1-5]$/.test(e.code)) { stop(); const f = Number(e.code.slice(5)); const s = items.find((x) => x?.glyph === `face:${f}`); if (s) this.run(s); return; }
    if (e.key === "Enter" || e.key === " ") {
      if ((e.target as HTMLElement).closest?.(".slot")) return; // its own click
      stop();
      if (this.hl >= 0) this.choose(this.hl);
      return;
    }
    if (e.key.length === 1) {
      const list = letterSlots(items as (Slot | null)[], e.key);
      if (!list.length) return;
      stop();
      if (list.length === 1) { this.choose(list[0]); return; }
      this.hl = list[(list.indexOf(this.hl) + 1) % list.length];
      this.drawRing();
    }
  };

  // ---------------------------------------------------------------- doing what was picked

  private run(s: FItem) {
    this.close();
    const d = s.do;
    if (!d) return;
    switch (d.do) {
      case "pick": this.answer(d.pick); break;
      case "note": this.note(); break;
      case "event": this.event(); break;
      case "details": this.details(); break;
      case "day": this.day(); break;
      case "open": this.openUrl(d.url, s.label); break;
      case "mom": this.momPick(d.item, s); break;
    }
  }

  private day() { location.href = "./day.html#v=timeline"; }

  /** Writes to the hub, says so, and offers to take it back. */
  private write(out: Out[], said: string) {
    if (!out.length) { this.toast(said); return; }
    const before = this.records();
    this.o.hub.record(out);
    this.o.hub.sync();
    this.draw();
    this.toast(said, "Undo", () => { this.o.hub.record(undo(before, out)); this.o.hub.sync(); this.draw(); this.toast("Taken back"); });
  }
  private ids() { const dev = this.o.hub.device(); return { entry: () => `${dev}:e:${hex()}`, moment: () => `${dev}:n:${hex()}` }; }
  private answer(p: Pick) { const d = answer(this.records(), p, Date.now(), this.ids()); this.write(d.out, d.said); }

  private openUrl(url: string, label: string) {
    let w: Window | null = null;
    try { w = window.open(url, "_blank"); if (w) w.opener = null; } catch { /* another site already: fine */ }
    if (!w) this.toast(`${label} was held back by the browser.`, "Open it", null, url);
  }

  private toast(text: string, action = "", go: (() => void) | null = null, href = "") {
    clearTimeout(this.toastTimer);
    this.toastEl.innerHTML = `<span>${esc(text)}</span>${!action ? "" : href ? `<a class="btn" target="_blank" rel="noopener" href="${esc(href)}">${esc(action)}</a>` : `<button class="btn" type="button">${esc(action)}</button>`}`;
    this.toastEl.hidden = false;
    this.toastEl.querySelector(".btn")?.addEventListener("click", () => { this.toastEl.hidden = true; go?.(); });
    this.toastTimer = setTimeout(() => { this.toastEl.hidden = true; }, action ? TOAST_MS : 5000);
  }

  private habitClick = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b) return;
    const now = Date.now(), tz = localZone(), h = habits(this.records(), now, tz).find((x) => x.key === (b.dataset.open ?? b.dataset.tick));
    if (!h) return;
    if (b.dataset.open !== undefined) { this.openUrl(h.url, h.label); return; }
    this.o.hub.record([habitDoc(h.key, !h.done, now, tz)]);
    this.o.hub.sync();
    this.draw();
  };

  // ---------------------------------------------------------------- boxes

  /** Asks something. `save` returns what's wrong, or nothing when it's done. */
  private box(title: string, body: string, save: (f: HTMLFormElement) => string | void | Promise<string | void>, ok = "Save", more = "") {
    this.dlg.innerHTML = `<form method="dialog"><h2 tabindex="-1" autofocus>${esc(title)}</h2>${body}<p class="result bad" role="alert"></p><div class="row end">${more}<button class="btn" type="button" data-cancel>${ok ? "Cancel" : "Close"}</button>${ok ? `<button class="btn primary" type="submit">${esc(ok)}</button>` : ""}</div></form>`;
    const f = this.dlg.querySelector("form")!;
    f.querySelector("[data-cancel]")!.addEventListener("click", () => this.dlg.close());
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const bad = await save(f);
      if (bad) f.querySelector(".result")!.textContent = bad; else this.dlg.close();
    });
    f.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) f.requestSubmit(); });
    this.dlg.showModal();
    return f;
  }
  private chips(name: string, list: { id: string; label: string }[], on: string[], many: boolean, first = 12): string {
    const chip = (x: { id: string; label: string }, i: number) => `<label class="fchip"${i >= first && !on.includes(x.id) ? " data-more hidden" : ""}><input type="${many ? "checkbox" : "radio"}" name="${name}" value="${esc(x.id)}"${on.includes(x.id) ? " checked" : ""}><span>${esc(x.label)}</span></label>`;
    return `<div class="fchips">${list.map(chip).join("")}${list.length > first ? `<button type="button" class="btn quiet" data-all>All ${list.length}</button>` : ""}</div>`;
  }
  private chipsLive(f: HTMLFormElement) {
    f.querySelectorAll<HTMLElement>("[data-all]").forEach((b) => b.addEventListener("click", () => { b.parentElement!.querySelectorAll<HTMLElement>("[data-more]").forEach((x) => { x.hidden = false; }); b.remove(); }));
    // a chosen one can be let go again
    f.querySelectorAll<HTMLInputElement>('.fchips input[type="radio"]').forEach((r) => {
      let was = r.checked;
      r.parentElement!.addEventListener("pointerdown", () => { was = r.checked; });
      r.addEventListener("click", () => { if (was) { r.checked = false; was = false; } });
    });
  }
  private picked = (f: HTMLFormElement, name: string) => [...f.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`)].map((i) => i.value);
  private named = (x: { emoji: string; title?: string; name?: string }, id: string) => ({ id, label: [x.emoji, x.title ?? x.name].filter(Boolean).join(" ") });

  private note() {
    const f = this.box("Add a note", `<textarea name="text" rows="4" aria-label="Note" placeholder="What's on your mind?"></textarea>`, () => {
      const text = f.querySelector("textarea")!.value;
      if (!text.trim()) return "Write something first.";
      this.answer({ pick: "NOTE", text });
    });
    f.querySelector("textarea")!.focus();
  }

  private event() {
    const r = this.records();
    const f = this.box("What just happened?", `<p class="fine">A moment in your diary. What you're doing goes on.</p>
      <h3>What</h3>${this.chips("act", actChoices(r).map((a) => this.named(a, a.id)), [], false)}
      <h3>With</h3>${this.chips("who", linkChoices(r, "person").map((l) => this.named(l, l.id)), [], true)}
      <textarea name="text" rows="2" aria-label="Note" placeholder="Note (optional)"></textarea>`, () => {
      const rec = eventRec(this.records(), { act: this.picked(f, "act")[0] ?? null, people: this.picked(f, "who"), text: f.querySelector("textarea")!.value }, Date.now(), this.ids());
      if (!rec) return "Pick what or who, or write a note.";
      this.write([rec], "Added to your diary");
    });
    this.chipsLive(f);
  }

  /** What's on: who's there, where, what else it is, and your own words for it. */
  private details() {
    const r = this.records(), e = latestEntry(r, Date.now());
    if (!e || e.act === "idle") { this.toast("Nothing's on. Swipe on Now to start something first."); return; }
    const s = scene(r, Date.now(), localZone());
    const people = linkChoices(r, "person", e.links ?? []), places = linkChoices(r, "place", e.links ?? []);
    const on = (l: { id: string }[]) => l.map((x) => x.id).filter((id) => (e.links ?? []).includes(id));
    const f = this.box(s.on?.acts.map((a) => [a.emoji, a.name].filter(Boolean).join(" ")).join(" + ") || "What's on", `
      ${e.plan ? "" : `<label>${esc(askWhich(s.on?.acts[0]?.name ?? ""))}<input name="title" list="ftitles" autocomplete="off" value="${esc(e.title ?? "")}"></label>
      <datalist id="ftitles">${titlesOf(r, e.act).map((t) => `<option value="${esc(t)}"></option>`).join("")}</datalist>`}
      <h3>Who's there</h3>${this.chips("who", [...people.map((l) => this.named(l, l.id))], on(people), true)}
      <label class="check"><input type="checkbox" name="alone"${store.get(ALONE) === e.id && !on(people).length ? " checked" : ""}> Just me</label>
      <h3>Where</h3>${this.chips("place", places.map((l) => this.named({ emoji: l.emoji || placeGlyph(l.title), title: l.title }, l.id)), on(places).slice(0, 1), false)}
      <h3>Also</h3>${this.chips("also", actChoices(r, e.extras).filter((a) => a.id !== e.act).map((a) => this.named(a, a.id)), e.extras, true, 8)}`, () => {
      const alone = f.querySelector<HTMLInputElement>('[name="alone"]')!.checked;
      const out = editEntry(this.records(), e.id, { people: alone ? [] : this.picked(f, "who"), place: this.picked(f, "place")[0] ?? null, extras: this.picked(f, "also"), title: f.querySelector<HTMLInputElement>('[name="title"]')?.value ?? "" });
      if (!out) return "That's been changed somewhere else meanwhile. Close this and look again.";
      store.set(ALONE, alone ? e.id : "");
      this.write([out], "Saved");
    });
    this.chipsLive(f);
    f.querySelector('[name="alone"]')!.addEventListener("change", (x) => { if ((x.target as HTMLInputElement).checked) f.querySelectorAll<HTMLInputElement>('[name="who"]').forEach((i) => { i.checked = false; }); });
    f.querySelectorAll('[name="who"]').forEach((i) => i.addEventListener("change", () => { f.querySelector<HTMLInputElement>('[name="alone"]')!.checked = false; }));
  }

  // ---------------------------------------------------------------- Mom's ring

  private async momSay(params: Record<string, string>) {
    this.toast("Saving to her sheet…");
    let said: string;
    try { said = await this.mom.send(params); }
    catch { this.toast("No answer from her sheet. Look there before trying again: it may have gone through."); return; }
    this.toast(said);
    this.readMom();
  }

  private async momPick(m: MomItem, s: FItem) {
    if (m.url) {
      const url = m.url === "sheet" ? this.mom.status()?.sheetUrl : m.url;
      if (url?.startsWith("https://")) this.openUrl(url, s.label); else this.toast("Her sheet's address hasn't been read yet.");
      return;
    }
    const field = m.field;
    if (!field) return;
    const send = momSend(m, this.mom.status(), Date.now(), localZone());
    if (send) { this.momSay(send); return; }
    const title = `${s.glyph} ${s.label}`, opts = (m.options ?? []).map(([id, label]) => ({ id, label }));
    if (m.ask === "links") {
      this.toast("Getting the list…");
      try {
        const list = (JSON.parse(await this.mom.send({ field })).docs ?? []) as { name: string; url: string }[];
        this.toastEl.hidden = true;
        this.box(title, `<ul class="flinks">${list.filter((x) => /^https?:/.test(x.url)).map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a></li>`).join("") || "<li>Nothing in it yet.</li>"}</ul>`, () => {}, "");
      } catch { this.toast("Couldn't get the list."); }
      return;
    }
    if (m.ask === "one" || m.ask === "many" || m.ask === "checks") {
      const many = m.ask !== "one";
      const f = this.box(title, this.chips("v", opts, m.ask === "checks" ? opts.map((o) => o.id) : [], many), () => {
        const v = this.picked(f, "v");
        if (!v.length) return "Pick one first.";
        this.momSay({ field: m.ask === "checks" ? "checks" : field, value: v.join(",") });
      });
      this.chipsLive(f);
      return;
    }
    const f = this.box(title, m.ask === "number" ? `<input name="v" inputmode="decimal" autocomplete="off" aria-label="${esc(s.label)}" placeholder="${esc(m.hint ?? "")}">` : `<textarea name="v" rows="3" aria-label="${esc(s.label)}" placeholder="${esc(m.hint ?? "")}"></textarea>`, () => {
      const v = f.querySelector<HTMLInputElement>('[name="v"]')!.value.trim();
      if (!v) return "Nothing entered yet.";
      if (m.ask === "number" && !/^\d+([.,]\d+)?$/.test(v)) return "That has to be a number.";
      this.momSay({ field, value: v });
    });
    f.querySelector<HTMLElement>('[name="v"]')!.focus();
  }

  // ---------------------------------------------------------------- settings

  settings() {
    const r = this.records(), was = this.mom.address(), setup = momSetup(r);
    const f = this.box("Flick settings", `
      <fieldset><legend>${esc(setup?.title ?? ZONE_NAMES.mom)}</legend>
        <label>Her sheet's address, as in Momma Log's settings<input name="mom" type="password" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec?key=…" value="${esc(was)}"></label>
        <p class="fine">It stays in this browser only.</p>
        <label class="btn loadf">${setup ? "Load another Flick file" : "Load your Flick file"}<input type="file" name="file" accept=".json,application/json"></label>
        <p class="fine" data-file>${setup ? "Her ring is loaded." : "The file holds her ring. Load it once: it goes to your hub, so every connected device gets it."}</p></fieldset>
      <label>Apps, clockwise from up<textarea name="apps" rows="8" spellcheck="false">${esc(appsText(r))}</textarea></label>
      <label>Habits<textarea name="habits" rows="4" spellcheck="false">${esc(habitsText(r))}</textarea></label>
      <p class="fine">One on each line: an emoji, a name, a web address. “AI: Claude https://…” puts it in a folder called AI. A line with only - leaves a direction empty.</p>`, () => {
      const v = (k: string) => f.querySelector<HTMLInputElement>(`[name="${k}"]`)!.value.trim();
      const address = v("mom"), bad = address && address !== was ? momUrlProblem(address) : "";
      if (bad) return bad;
      for (const k of ["apps", "habits"]) { const b = badLines(v(k)); if (b.length) return `This line needs a web address that starts with https://: ${b[0]}`; }
      const out: Out[] = [];
      if (v("apps") !== appsText(this.records()).trim()) out.push(textDoc("apps", v("apps")));
      if (v("habits") !== habitsText(this.records()).trim()) out.push(textDoc("habits", v("habits")));
      if (out.length) { this.o.hub.record(out); this.o.hub.sync(); }
      if (address !== was) { this.mom.connect(address); this.readMom().then((ok) => { if (address && !ok) this.toast("Her sheet didn't answer. Check its address and key."); }); }
      this.draw();
    });
    f.querySelector<HTMLInputElement>('[name="file"]')!.addEventListener("change", async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0], say = f.querySelector("[data-file]")!;
      if (!file) return;
      try {
        const recs = thingRecords(readThings(await file.text()), this.records());
        if (recs.length) { this.o.hub.save(recs as unknown as Parameters<HubClient["save"]>[0]); this.o.hub.sync(); }
        const now = this.records();
        f.querySelector<HTMLTextAreaElement>('[name="apps"]')!.value = appsText(now);
        f.querySelector<HTMLTextAreaElement>('[name="habits"]')!.value = habitsText(now);
        say.textContent = recs.length ? "Loaded." : "You already have everything in that file.";
        this.draw();
      } catch (x) { say.textContent = x instanceof Error ? x.message : "That didn't load."; }
    });
  }
}
