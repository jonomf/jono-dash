// A place's picture, worked out from its name when it has no emoji of its own (Places.kt in flick-widget). Pure.
const WORDS: [string, string][] = [ // checked in this order, whole words only: "Coffee shop" is a café
  ["☕", "cafe café coffee coffeehouse espresso tea teahouse bakery"],
  ["🏥", "hospital clinic doctor doctors dr dentist pharmacy medical therapy therapist rehab urgent"],
  ["🏋️", "gym fitness climbing yoga pool studio"],
  ["✈️", "airport plane flight airplane"],
  ["🚗", "car driving drive bus train station subway road transit uber lyft"],
  ["🛏️", "hotel motel hostel airbnb inn cabin"],
  ["📚", "library school university college campus class"],
  ["🍴", "restaurant diner bar pub brewery pizza food kitchen taqueria grill"],
  ["🛍️", "store shop market supermarket grocery groceries mall"],
  ["🌳", "park beach trail garden woods forest lake outside outdoors hike yard mountain"],
  ["💼", "work office desk coworking cowork"],
];
const HOUSES = new Set(["house", "home", "place", "apartment", "apt", "flat", "condo"]);

/** Whose house: "Ana's" of "Ana's House". Null when it doesn't say. */
export function owner(name: string): string | null {
  const parts = name.trim().split(/\s+/), i = parts.findIndex((p) => /('s|s')$/i.test(p.replace("’", "'")));
  return i < 0 ? null : parts.slice(0, i + 1).join(" ");
}
const words = (name: string) => name.toLowerCase().replaceAll("’", "'").split(/[^\p{L}\p{N}']+/u).filter(Boolean);
const someones = (name: string) => HOUSES.has(words(name).at(-1) ?? "") && owner(name) !== null;

export function placeGlyph(name: string): string {
  const w = words(name);
  if (someones(name)) return "🏡";
  if (w.includes("home")) return "🏠";
  const hit = WORDS.find(([, list]) => list.split(" ").some((x) => w.includes(x)));
  return hit ? hit[0] : w.some((x) => HOUSES.has(x) && x !== "place") ? "🏡" : "📍";
}
/** What the pill says next to its picture: a house already looks like one, so only whose it is. */
export const placeShort = (name: string) => (someones(name) ? owner(name)! : name);
