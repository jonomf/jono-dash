// Slots for tiles still to come. No data: just where they'll go.
import type { Tile } from "./registry.ts";

function coming(id: string, title: string, blurb: string, what: string): Tile {
  return { id, title, blurb, size: "small", status: "coming", link: () => null, today: () => `<p class="muted">${what}</p>` };
}

export const gardenTile = coming("garden", "Garden", "Keeping in touch with people", "Coming: the people garden, who you've seen lately and who to reach out to.");
export const projectsTile = coming("projects", "Projects", "Your repos and apps at a glance", "Coming: each project's health, next steps and reviews, from GitHub.");
