// Talks to the Now hub: settings, the saved copy of what's been read, the outbox, and the requests.
// Rules live in records.ts and outbox.ts. The URL and key stay in this browser's localStorage only:
// never in the source, the URL bar, logs or messages. Jono Dash reads the log, and writes the doing
// ring's answers (src/logic/doing.ts) and its own pages' records (`save`): kept in the outbox, pushed
// first at the next sync.
import { batch, enqueue, front, local, sent, stamp, type OutRec } from "./outbox.ts";
import { applyReply, dropOldMoments, emptyState, nextRequest, problemOf, prune, READS, type HubState, type Problem, type Records, type Reply, type Request } from "./records.ts";

const CONFIG = "jonodash:hub";
const STATE = "jonodash:hub:state";
const META = "jonodash:hub:meta";
const DEVICE = "jonodash:hub:device";
const OUTBOX = "jonodash:hub:outbox";
/** The hub may hold a request 25 s while it's busy. */
const TIMEOUT = 45_000;
/** Pages read in one sync, at most (a first read of a big log takes a few syncs). */
const MAX_PAGES = 40;

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type Fetch = (url: string, init: RequestInit) => Promise<Pick<Response, "text">>;
type Exclusive = <T>(fn: () => Promise<T>) => Promise<T>;

export interface HubConfig { url: string; key: string }
interface Meta { lastSync: number | null; sheetUrl: string | null }
export interface HubView {
  connected: boolean;
  syncing: boolean;
  problem: Problem | null;
  /** when the hub last answered in full (ms), kept across visits */
  lastSync: number | null;
  /** answers made here and not sent yet */
  waiting: number;
  sheetUrl: string | null;
  records: Records;
}

export class HubError extends Error {
  problem: Problem;
  constructor(problem: Problem) { super(problem); this.problem = problem; }
}

export class HubClient {
  private store: Store;
  private fetch: Fetch;
  private now: () => number;
  private exclusive: Exclusive;
  private online: () => boolean;
  private listeners = new Set<() => void>();
  private running: Promise<boolean> | null = null;
  private problem: Problem | null = null;
  private memory = new Map<string, string>();
  private cached: HubView | null = null;

  constructor(o: { store: Store; fetch: Fetch; now?: () => number; exclusive?: Exclusive; online?: () => boolean }) {
    this.store = o.store;
    this.fetch = o.fetch;
    this.now = o.now ?? Date.now;
    this.exclusive = o.exclusive ?? ((fn) => fn());
    this.online = o.online ?? (() => true);
  }

  // ---- storage
  private read(key: string): string | null {
    if (this.memory.has(key)) return this.memory.get(key)!;
    try { return this.store.getItem(key); } catch { return null; }
  }
  private write(key: string, value: string) {
    try { this.store.setItem(key, value); this.memory.delete(key); } catch { this.memory.set(key, value); }
  }
  private state(): HubState {
    try {
      const st: HubState = { ...emptyState(), reads: 0, ...JSON.parse(this.read(STATE) || "{}") };
      return st.reads === READS ? st : { ...st, since: 0, reads: READS };
    } catch { return emptyState(); }
  }
  outbox(): OutRec[] {
    // an older outbox was a map by id (movies only); its records still go out
    try { const b = JSON.parse(this.read(OUTBOX) || "[]"); return Array.isArray(b) ? b : b && typeof b === "object" ? Object.values(b) as OutRec[] : []; } catch { return []; }
  }
  private meta(): Meta {
    try { return { lastSync: null, sheetUrl: null, ...JSON.parse(this.read(META) || "{}") }; } catch { return { lastSync: null, sheetUrl: null }; }
  }
  config(): HubConfig | null {
    try {
      const c = JSON.parse(this.read(CONFIG) || "null");
      return c?.url && c?.key ? { url: String(c.url), key: String(c.key) } : null;
    } catch { return null; }
  }
  /** `jd-` and six hex digits, made once per browser */
  device(): string {
    let d = this.read(DEVICE);
    if (!d || !/^jd-[0-9a-f]{6}$/.test(d)) {
      d = `jd-${[...crypto.getRandomValues(new Uint8Array(3))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
      this.write(DEVICE, d);
    }
    return d;
  }

  // ---- for the UI
  changed = () => { this.cached = null; this.listeners.forEach((l) => l()); };
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  view = (): HubView => {
    if (this.cached) return this.cached;
    const m = this.meta();
    return (this.cached = {
      connected: !!this.config(), syncing: !!this.running, problem: this.problem,
      lastSync: m.lastSync, sheetUrl: m.sheetUrl, records: this.state().records, waiting: this.outbox().length,
    });
  };

  // ---- settings
  connect(c: HubConfig) {
    const old = this.config();
    // another hub is another log: its cursor and records mean nothing there
    if (old && old.url !== c.url) { this.write(STATE, JSON.stringify(emptyState())); this.write(META, "{}"); this.write(OUTBOX, "[]"); }
    this.write(CONFIG, JSON.stringify({ url: c.url, key: c.key }));
    this.problem = null;
    this.changed();
  }
  disconnect() {
    for (const k of [CONFIG, STATE, META, OUTBOX]) {
      this.memory.delete(k);
      try { this.store.removeItem(k); } catch { /* nothing stored */ }
    }
    this.problem = null;
    this.changed();
  }
  /** Asks for next to nothing and pushes nothing. */
  async test(c: HubConfig): Promise<Problem | null> {
    try {
      await this.post(c, { key: c.key, dev: this.device(), push: [], since: 0, limit: 1, epoch: 0 });
      return null;
    } catch (e) {
      return e instanceof HubError ? e.problem : "network";
    }
  }

  private async post(c: HubConfig, body: Request): Promise<Reply> {
    if (!this.online()) throw new HubError("offline");
    let text: string;
    try {
      // a "simple" request: Apps Script doesn't answer CORS preflights
      const r = await this.fetch(c.url, {
        method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body),
        redirect: "follow", credentials: "omit", signal: AbortSignal.timeout(TIMEOUT),
      });
      text = await r.text();
    } catch {
      throw new HubError("network");
    }
    let reply: Reply;
    try { reply = JSON.parse(text); } catch { throw new HubError("not-hub"); }
    if (!reply || typeof reply !== "object" || typeof reply.ok !== "boolean") throw new HubError("not-hub");
    if (!reply.ok) throw new HubError(problemOf(String(reply.error ?? "")));
    return reply;
  }

  /** The pages' records (movies, recipes, trips…): kept and sent like the doing ring's. */
  save(recs: (Record<string, unknown> & { k: string; id: string })[]) { this.record(recs); }

  /**
   * Keep records made here (no `v`/`dev` yet): stamped, shown at once, and queued for the next
   * sync. Returns them as stamped. Call `sync()` after to send them now.
   */
  record(recs: (Record<string, unknown> & { k: string; id: string })[]): OutRec[] {
    if (!recs.length) return [];
    const st = this.state();
    const out = stamp(recs, st.records, this.now(), this.device());
    this.write(STATE, JSON.stringify({ ...st, records: local(st.records, out) }));
    this.write(OUTBOX, JSON.stringify(enqueue(this.outbox(), out)));
    this.changed();
    return out;
  }

  /** Read what's new. True when it all went through. A sync under way is shared. */
  sync(): Promise<boolean> {
    if (!this.config()) return Promise.resolve(false);
    this.running ??= this.exclusive(() => this.run()).catch(() => { this.problem = "network"; return false; })
      .finally(() => { this.running = null; this.changed(); });
    this.changed();
    return this.running;
  }

  private async run(): Promise<boolean> {
    const c = this.config();
    if (!c) return false;
    const same = () => { const x = this.config(); return x?.url === c.url && x.key === c.key; };
    try {
      let sheetUrl: string | null = this.meta().sheetUrl;
      for (let page = 0; ; page++) {
        const before = this.state();
        // push first, then read, in the same request
        const taken = front(this.outbox());
        const push = batch(taken, this.now());
        const reply = await this.post(c, nextRequest(before, c.key, this.device(), push));
        if (!same()) return false; // disconnected or changed meanwhile
        if (push.length) this.write(OUTBOX, JSON.stringify(sent(this.outbox(), taken)));
        if (typeof reply.sheetUrl === "string" && /^https:\/\/docs\.google\.com\//.test(reply.sheetUrl)) sheetUrl = reply.sheetUrl;
        // what was pushed is saved at the version the hub has
        let st = applyReply({ ...this.state(), records: local(this.state().records, push) }, reply);
        st = { ...st, records: reply.more ? dropOldMoments(st.records, this.now()) : prune(st.records, this.now()) };
        this.write(STATE, JSON.stringify(st));
        const stuck = !!reply.more && st.since <= before.since && st.epoch === before.epoch;
        if (stuck) throw new HubError("hub");
        const waiting = this.outbox().length > 0;
        if ((!reply.more && !waiting) || page + 1 >= MAX_PAGES) {
          if (!reply.more) this.write(META, JSON.stringify({ lastSync: this.now(), sheetUrl }));
          break;
        }
      }
      this.problem = null;
      return true;
    } catch (e) {
      this.problem = e instanceof HubError ? e.problem : "network";
      return false;
    }
  }
}

let shared: HubClient | null = null;
/** This browser's client. In the laptop app the hub is reached through the app (src/desktop.ts). */
export function hubClient(viaApp: Fetch | null = null): HubClient {
  if (!shared) {
    shared = new HubClient({
      store: localStorage, fetch: viaApp ?? ((u, i) => fetch(u, i)), online: () => navigator.onLine !== false,
      // one tab reads at a time: they share the cursor
      exclusive: (fn) => (navigator.locks ? (navigator.locks.request("jonodash-hub", fn) as ReturnType<typeof fn>) : fn()),
    });
    window.addEventListener("storage", (e) => { if (e.key === null || e.key.startsWith("jonodash:hub")) shared!.changed(); });
  }
  return shared;
}
