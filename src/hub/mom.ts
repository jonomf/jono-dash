// Mom's sheet, through the same Apps Script web app the phone's Momma Log uses. Its address (with its key)
// is kept in this browser's localStorage only. Nothing about her is in this repo: what her ring holds comes
// from a file loaded once, and how she is from her sheet at run time.
import { dayName, type MomStatus } from "../logic/flick.ts";
import { localZone } from "../time.ts";
import { urlProblem } from "./records.ts";

const CONFIG = "jonodash:mom";
const STATUS = "jonodash:mom:status";
const TIMEOUT = 45_000;

/** What's wrong with the address, or "". */
export function momUrlProblem(text: string): string {
  let u: URL;
  try { u = new URL(text.trim()); } catch { return "That isn't a web address."; }
  return urlProblem(u.origin + u.pathname) || (u.searchParams.get("key") ? "" : "Her sheet's address needs its key: it ends in ?key=…");
}

export class MomSheet {
  private listeners = new Set<() => void>();
  private store: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  private fetch: (url: string, init: RequestInit) => Promise<Pick<Response, "text">>;
  constructor(store: MomSheet["store"], fetch: MomSheet["fetch"]) { this.store = store; this.fetch = fetch; }

  subscribe(l: () => void) { this.listeners.add(l); }
  private changed() { this.listeners.forEach((l) => l()); }
  address(): string { try { return this.store.getItem(CONFIG) ?? ""; } catch { return ""; } }
  connect(address: string) {
    try {
      this.store.removeItem(STATUS);
      if (address) this.store.setItem(CONFIG, address.trim()); else this.store.removeItem(CONFIG);
    } catch { /* private mode: nothing kept */ }
    this.changed();
  }
  status(): MomStatus | null { try { return JSON.parse(this.store.getItem(STATUS) || "null"); } catch { return null; } }

  /** The script's words. Throws when there was no answer. */
  async send(params: Record<string, string>): Promise<string> {
    const u = new URL(this.address());
    // a form post is a "simple" request (no preflight), and keeps the key out of the address
    const body = new URLSearchParams({ key: u.searchParams.get("key") ?? "", tz: localZone(), at: String(Date.now()), ...params });
    const r = await this.fetch(u.origin + u.pathname, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" }, body: body.toString(),
      redirect: "follow", credentials: "omit", signal: AbortSignal.timeout(TIMEOUT),
    });
    const text = (await r.text()).trim();
    if (text.startsWith("<")) throw new Error("page");
    return text;
  }

  /** Reads how she is. False when it couldn't: what was read last stays. */
  async refresh(): Promise<boolean> {
    if (!this.address()) return false;
    const address = this.address(), day = dayName(Date.now(), localZone());
    try {
      const j = JSON.parse(await this.send({ field: "status" }));
      if (address !== this.address()) return false;
      const s: MomStatus = { at: Date.now(), day, sleep: j.sleep ?? {}, today: j.today ?? {}, sheetUrl: String(j.sheetUrl ?? "") };
      try { this.store.setItem(STATUS, JSON.stringify(s)); } catch { /* shown again after the next read */ }
      this.changed();
      return true;
    } catch { return false; }
  }
}
