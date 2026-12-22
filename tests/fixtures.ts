// Invented test data only. Nothing here is real.
import type { Records } from "../src/hub/records.ts";
import { merge } from "../src/hub/records.ts";

export const LA = "America/Los_Angeles";
export const TOKYO = "Asia/Tokyo";
/** 2026-06-10 in Los Angeles (UTC-7): wall time to instant */
export const la = (h: number, mi = 0, d = 10) => Date.UTC(2026, 5, d, h + 7, mi);

let v = 1000;
export const act = (id: string, name: string, group = "", extra: object = {}) =>
  ({ k: "act", id, v: v++, dev: "ph-aaaaaa", name, emoji: "", color: -16776961, show: true, group, ...extra });
export const entry = (id: string, a: string, start: number, extra: object = {}) =>
  ({ k: "entry", id, v: v++, dev: "ph-aaaaaa", act: a, start, links: [], ctx: null, title: null, extras: [], ...extra });

export const ACTS = [
  act("ph-aaaaaa:a:1", "Code", "Work"),
  act("ph-aaaaaa:a:2", "Walk", "Body"),
  act("ph-aaaaaa:a:3", "Lunch", "Life"),
  act("ph-aaaaaa:a:4", "Reading", ""),
];

export const recs = (...raw: unknown[]): Records => merge({}, [...ACTS, ...raw]);
