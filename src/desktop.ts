// The laptop app (Tauri, src-tauri/) around the same web app. In a plain browser none of this is
// there and everything still works: these helpers just say "not the app".
import type { Fetch } from "./hub/client.ts";

interface TauriGlobal {
  core: { invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T> };
  event: { listen: (name: string, cb: (e: { payload: unknown }) => void) => Promise<() => void> };
  window: { getCurrentWindow: () => { label: string; hide: () => Promise<void>; show: () => Promise<void>; setFocus: () => Promise<void> } };
}
const tauri = (): TauriGlobal | null => ((globalThis as { __TAURI__?: TauriGlobal }).__TAURI__ ?? null);

export const isDesktop = () => !!tauri();

export function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const t = tauri();
  return t ? t.core.invoke<T>(cmd, args) : Promise.reject(new Error("not the app"));
}

/**
 * In the app the hub is reached through the app itself (Rust, `hub_post`): the page's own origin
 * isn't a web one, and the app only ever posts to a Google Apps Script web app.
 */
export function desktopFetch(): Fetch | null {
  if (!tauri()) return null;
  return async (url, init) => {
    const text = await invoke<string>("hub_post", { url, body: String(init.body ?? "") });
    return { text: async () => text };
  };
}

export function hideWindow(): void {
  tauri()?.window.getCurrentWindow().hide().catch(() => {});
}

/** The app shows the ring window and says so: start a fresh ring. */
export function onRingOpen(cb: () => void): void {
  tauri()?.event.listen("ring-open", () => cb()).catch(() => {});
}

export interface DesktopSettings {
  shortcut: string;
  /** null when it's registered; else why not (another app has it, or Wayland: see the README) */
  shortcutProblem: string | null;
  autostart: boolean;
  /** the command a desktop shortcut can run instead */
  ringCommand: string;
}
