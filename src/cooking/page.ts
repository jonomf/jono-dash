// The Cooking page: recipes you know, recipes you want to try. All of it comes from the hub's
// `recipe` records (docs/cooking.md), and changes are saved the same way.
import "../styles/movies.css";
import "../styles/cooking.css";
import { $, hub, start, syncLine } from "../frame.ts";
import { dayKey, length } from "../logic/movies.ts";
import { clean, cook, freeKey, known, last, lines, link, matches, MAX_TEXT, readRecipes, recipeId, recipeRecords, recipes, site, toTry, type Recipe, type RecipeFields } from "../logic/recipes.ts";
import { esc } from "../tiles/registry.ts";
import { dayText, sinceDay } from "./words.ts";

let all: Recipe[] = [], q = "", picked = "", openK = "", from = "", editing = false, dirty = false;
/** ingredients ticked off while cooking: only for this visit */
const ticked = new Map<string, Set<string>>();
const byKey = (k: string) => all.find((r) => r.k === k);
const today = () => dayKey(new Date());

// ---------------------------------------------------------------- the two lists
const source = (r: Recipe) => r.from || site(r.url);
function card(r: Recipe): string {
  const n = lines(r.ing).filter((l) => !l.head).length;
  const facts = [r.mins && length(r.mins), n && `${n} ingredient${n > 1 ? "s" : ""}`].filter(Boolean).join(" · ");
  return `<button class="rc${r.k === picked ? " picked" : ""}" type="button" data-k="${esc(r.k)}"><span class="t">${esc(r.t)}</span>${source(r) ? `<span class="m">${esc(source(r))}</span>` : ""}${facts ? `<span class="m">${esc(facts)}</span>` : ""}${last(r) ? `<span class="w">Cooked ${esc(sinceDay(last(r), today()))}</span>` : ""}${r.fav ? `<span class="fv">Favorite</span>` : ""}</button>`;
}
function drawLists() {
  for (const [id, n, L, none] of [["#klist", "#kn", known(all), "None yet. Add one below, or tap “Cooked it today” on one you wanted to try."],
    ["#tlist", "#tn", toTry(all), "Nothing waiting. Add one below when something looks good."]] as [string, string, Recipe[], string][]) {
    const hit = L.filter((r) => matches(r, q));
    $(n).textContent = L.length ? String(hit.length) : "";
    const focus = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(`${id} [data-k]`)?.dataset.k;
    $(id).innerHTML = hit.length ? `<div class="rgrid">${hit.map(card).join("")}</div>` : `<p class="muted">${L.length ? "Nothing here matches your search." : none}</p>`;
    if (focus) [...document.querySelectorAll<HTMLElement>(`${id} [data-k]`)].find((e) => e.dataset.k === focus)?.focus({ preventScroll: true });
  }
  $("#finder").hidden = all.length < 2;
  $<HTMLButtonElement>("#pickb").disabled = !all.some((r) => matches(r, q));
}

// ---------------------------------------------------------------- one recipe
const chip = (attrs: string, label: string, on: boolean) => `<button class="chip" type="button" ${attrs} aria-pressed="${on}">${esc(label)}</button>`;
function view(r: Recipe): string {
  const ing = lines(r.ing), steps = lines(r.steps), got = ticked.get(r.k) ?? new Set();
  const meta = [r.from && `From ${r.from}`, r.mins && length(r.mins), r.serves && `Serves ${r.serves}`].filter(Boolean).join(" · ");
  const note = r.src ? `obsidian://open?${r.vault ? `vault=${encodeURIComponent(r.vault)}&` : ""}file=${encodeURIComponent(r.src)}` : "";
  let list = "", open = false;
  for (const s of steps) {
    if (s.head) { list += `${open ? "</ol>" : ""}<h4>${esc(s.text)}</h4>`; open = false; }
    else { if (!open) { list += "<ol>"; open = true; } list += `<li>${esc(s.text)}</li>`; }
  }
  if (open) list += "</ol>";
  const done = r.cooked.includes(today());
  return `<div class="sbar">${"wakeLock" in navigator ? chip(`data-wake="1"`, "Keep screen on", !!lock) : ""}<button class="btn" type="button" data-edit="1">Edit</button><button class="btn" type="button" id="close">Close</button></div>
    <h2 id="st">${esc(r.t)}</h2>${meta ? `<p class="muted">${esc(meta)}</p>` : ""}
    ${r.url ? `<p><a class="btn primary" href="${esc(r.url)}" target="_blank" rel="noopener">Open the recipe at ${esc(site(r.url))}</a></p>` : ""}
    ${r.note ? `<div class="box note">${esc(r.note)}</div>` : ""}
    ${ing.length ? `<h3>Ingredients</h3><div class="ing">${ing.map((l, i) => (l.head ? `<h4>${esc(l.text)}</h4>` : `<label><input type="checkbox" data-tick="${i}:${esc(l.text)}"${got.has(`${i}:${l.text}`) ? " checked" : ""}><span>${esc(l.text)}</span></label>`)).join("")}</div>` : ""}
    ${steps.length ? `<h3>Steps</h3><div class="steps">${list}</div>` : ""}
    ${!ing.length && !steps.length ? `<p class="muted">No ingredients or steps written down${r.url ? " here; they’re at the link" : " yet"}.</p>` : ""}
    <h3>Cooking it</h3><div class="cta"><button class="btn${done ? "" : " primary"}" type="button" data-cook="1"${done ? " disabled" : ""}>${done ? "Cooked today" : "Cooked it today"}</button></div>
    ${r.cooked.length ? `<p class="fine days">${r.cooked.length === 1 ? "Once" : `${r.cooked.length} times`}: ${[...r.cooked].reverse().slice(0, 12).map((d) => `<button class="dayx" type="button" data-day="${d}" aria-label="Remove ${esc(dayText(d, today()))}">${esc(dayText(d, today()))} <span aria-hidden="true">×</span></button>`).join(" ")}</p>` : ""}
    <div class="chips stat">${chip(`data-st="know"`, "You know it", r.st === "know")}${chip(`data-st="try"`, "Want to try", r.st === "try")}${chip(`data-fav="1"`, "Favorite", !!r.fav)}</div>
    ${note ? `<p><a href="${esc(note)}">Your Obsidian note: ${esc(r.src)}</a></p>` : ""}
    <p class="fine" id="saved" role="status"></p>`;
}
function form(r: Recipe): string {
  const box = (id: string, label: string, v = "", hint = "", rows = 6) => `<label>${label}${hint ? `<span class="fine">${hint}</span>` : ""}<textarea class="field" name="${id}" rows="${rows}" maxlength="${MAX_TEXT}">${esc(v)}</textarea></label>`;
  return `<form id="ef" class="ef"><h2 id="st">Edit recipe</h2>
    <label>Name<input class="field" name="t" required maxlength="200" value="${esc(r.t)}" autocomplete="off"></label>
    <label>Link<input class="field" name="url" inputmode="url" value="${esc(r.url)}" autocomplete="off" spellcheck="false"></label>
    <label>Who or where it’s from<input class="field" name="from" maxlength="300" value="${esc(r.from)}" autocomplete="off"></label>
    <div class="two"><label>Minutes, in all<input class="field" name="mins" type="number" min="1" max="9999" inputmode="numeric" value="${r.mins ?? ""}"></label><label>Serves<input class="field" name="serves" maxlength="40" value="${esc(r.serves)}" autocomplete="off"></label></div>
    ${box("ing", "Ingredients", r.ing, "One per line. End a line with : to make it a heading.", 9)}${box("steps", "Steps", r.steps, "One per line.", 9)}${box("note", "Notes", r.note, "", 4)}
    <p class="fine bad" id="emsg" role="alert"></p>
    <div class="cta"><button class="btn primary" type="submit">Save</button><button class="btn" type="button" data-cancel="1">Cancel</button><button class="btn quiet" type="button" data-gone="1">Remove recipe</button></div></form>`;
}
let drawn = "";
function drawSheet(force = false) {
  const r = byKey(openK);
  if (!r) { if (openK) close(); return; }
  if (editing && !force) return; // don't pull the form out from under the typing
  const html = editing ? form(r) : view(r);
  if (html === drawn && !force) return;
  const a = document.activeElement as HTMLElement | null, at = a?.closest("#sheet") && a.outerHTML.match(/ data-[a-z]+="[^"]*"/)?.[0].trim();
  drawn = html;
  $("#sheet").innerHTML = html;
  if (at) $("#sheet").querySelector<HTMLElement>(`[${at}]`)?.focus({ preventScroll: true });
  else if (force) $("#sheet").querySelector<HTMLElement>(editing ? "input" : "#close")?.focus({ preventScroll: true });
}
function open(k: string, edit = false) {
  if (!openK) from = k;
  openK = k; editing = edit; dirty = false;
  $("#sh").className = "open";
  drawSheet(true);
  $("#sheet").scrollTop = 0;
  setTimeout(() => { if (openK === k && !$("#sheet").contains(document.activeElement)) $("#sheet").querySelector<HTMLElement>("input,button")?.focus({ preventScroll: true }); }, 60);
}
function close() {
  if (editing && dirty && !keepForm()) return;
  openK = ""; editing = dirty = false;
  $("#sh").className = "";
  void wake(false);
  [...document.querySelectorAll<HTMLElement>("main [data-k]")].find((x) => x.dataset.k === from)?.focus({ preventScroll: true });
}

// ---- keep the screen on while cooking (browsers let go of it when the page is hidden)
let lock: { release(): Promise<void> } | null = null, wanted = false;
async function wake(on: boolean) {
  wanted = on;
  try {
    if (on && !lock) {
      const got = await navigator.wakeLock.request("screen");
      if (!wanted) return void got.release();
      lock = got;
      got.addEventListener("release", () => { if (lock === got) lock = null; drawSheet(); });
    } else if (!on && lock) { const l = lock; lock = null; await l.release(); }
  } catch { say("This device wouldn’t keep the screen on."); }
  if (openK) drawSheet();
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && wanted) void wake(true); });

// ---------------------------------------------------------------- saving
const say = (t: string) => { const e = document.querySelector("#saved"); if (e) e.textContent = t; };
let sending: ReturnType<typeof setTimeout> | undefined;
function save(k: string, patch: Partial<RecipeFields>) {
  const { k: _k, ...had } = byKey(k) ?? { k, t: "", st: "try" as const, added: new Date().toISOString() };
  hub.save([{ k: "recipe", id: recipeId(k), c: clean({ ...had, ...patch, at: new Date().toISOString() }) }]);
  clearTimeout(sending);
  sending = setTimeout(() => hub.sync(), 1500);
}
/** Save what's in the form. False when something in it needs fixing first. */
function keepForm(): boolean {
  const f = new FormData($<HTMLFormElement>("#ef")), v = (n: string) => String(f.get(n) ?? "").trim();
  const bad = !v("t") ? "It needs a name." : v("url") && !link(v("url")) ? "That link isn’t a web address." : "";
  $("#emsg").textContent = bad;
  if (bad) return false;
  const k = openK;
  editing = dirty = false;
  save(k, { t: v("t"), url: v("url"), from: v("from"), mins: Number(v("mins")) || undefined, serves: v("serves"), ing: v("ing"), steps: v("steps"), note: v("note") });
  return true;
}
async function load(input: HTMLInputElement) {
  const file = input.files?.[0], msg = $("#fmsg");
  input.value = "";
  if (!file) return;
  try {
    const recs = recipeRecords(readRecipes(await file.text()), hub.view().records);
    hub.save(recs as unknown as Parameters<typeof hub.save>[0]);
    msg.textContent = recs.length ? `Loaded ${recs.length} recipe${recs.length > 1 ? "s" : ""}.` : "You already have everything in that file.";
    hub.sync();
  } catch (e) { msg.textContent = e instanceof Error ? e.message : "That didn’t load."; }
}

// ---------------------------------------------------------------- drawing it all
let before = "";
function render() {
  const v = hub.view();
  syncLine(v, Date.now());
  // the frame redraws every half minute and on every sync: only touch the page when recipes changed
  const now = JSON.stringify([today(), Object.values(v.records).filter((r) => r.k === "recipe").map((r) => [r.id, r.v, r.dev])]);
  if (now === before) return;
  before = now;
  all = recipes(v.records);
  const k = known(all).length;
  $("#lede").textContent = all.length ? `${k} you know, ${all.length - k} you want to try.`
    : v.connected ? "No recipes yet. Add your first one below." : "No recipes in this browser yet. Add one below, or connect the hub in Settings.";
  drawLists();
  if (openK) drawSheet();
}

// ---------------------------------------------------------------- taps and typing
document.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest("button");
  if (!t) return;
  const d = t.dataset;
  if (t.id === "close") return close();
  if (t.id === "pickb") {
    const L = all.filter((r) => matches(r, q)), other = L.filter((r) => r.k !== picked), pool = other.length ? other : L;
    if (!pool.length) return;
    picked = pool[Math.floor(Math.random() * pool.length)].k;
    drawLists();
    return open(picked);
  }
  if (d.addk) return open(d.addk, true);
  if (d.k) return open(d.k);
  const r = byKey(openK);
  if (!r) return;
  if (d.wake) return void wake(!lock);
  if (d.edit) { editing = true; dirty = false; drawSheet(true); $("#sheet").scrollTop = 0; return; }
  if (d.cancel) { editing = dirty = false; return drawSheet(true); }
  if (d.gone) { if (confirm(`Remove “${r.t}” from your recipes?`)) { const k = openK; dirty = false; close(); save(k, { st: "gone" }); } return; }
  if (d.cook) { const was = r.st; save(openK, cook(r, today())); return say(was === "try" ? "Saved. It’s with the recipes you know now." : "Saved"); }
  if (d.day) { save(openK, { cooked: r.cooked.filter((x) => x !== d.day) }); return say("Saved"); }
  if (d.st) { save(openK, { st: d.st as "know" | "try" }); return say("Saved"); }
  if (d.fav) { save(openK, { fav: r.fav ? 0 : 1 }); return say("Saved"); }
});
document.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "file") return void load(t);
  if (t.dataset.tick && openK) {
    const s = ticked.get(openK) ?? new Set<string>();
    if (t.checked) s.add(t.dataset.tick); else s.delete(t.dataset.tick);
    ticked.set(openK, s);
  }
});
document.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "q") { q = t.value; drawLists(); }
  else if (t.closest("#ef")) dirty = true;
});
$("#sheet").addEventListener("submit", (e) => { e.preventDefault(); if (keepForm()) { drawSheet(true); $("#sheet").scrollTop = 0; say("Saved"); } });
$("#scrim").addEventListener("click", close);
document.addEventListener("keydown", (e) => {
  if (!openK) return;
  if (e.key === "Escape") return close();
  if (e.key !== "Tab") return;
  const f = [...$("#sheet").querySelectorAll<HTMLElement>("button:not(:disabled),a,input,textarea")], a = f[0], z = f[f.length - 1];
  if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
  else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
});
$("#addf").addEventListener("submit", (e) => {
  e.preventDefault();
  const ti = $<HTMLInputElement>("#at"), ui = $<HTMLInputElement>("#au"), t = ti.value.trim(), msg = $("#aok");
  const as = ((e as SubmitEvent).submitter as HTMLElement | null)?.dataset.as === "know" ? "know" : "try";
  if (!t) return;
  if (ui.value.trim() && !link(ui.value)) { msg.textContent = "That link isn’t a web address."; return ui.focus(); }
  const ex = all.find((r) => r.t.toLowerCase() === t.toLowerCase());
  const k = ex?.k ?? freeKey(t, all);
  if (!ex) { save(k, { t, st: as, url: ui.value }); ti.value = ui.value = ""; }
  msg.innerHTML = `${ex ? `You already have “${esc(ex.t)}”.` : `Added “${esc(t)}”.`} <button class="btn" type="button" data-addk="${esc(k)}">${ex ? "Edit it" : "Add ingredients and steps"}</button>`;
});
$("#sync").addEventListener("click", () => { if (hub.view().connected) hub.sync(); else location.href = "./#settings"; });
addEventListener("pagehide", () => { if (editing && dirty) keepForm(); });

start(render);
