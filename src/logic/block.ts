// A block of time, the shape every tile hands to anything that draws times. A shared calendar
// component (day / week / timeline, used by Now, Backplan and this dashboard) is planned; it will
// take these as they are.
export interface Block {
  /** stable id, unique among the blocks shown together */
  id: string;
  start: number;
  /** ms; for something still running, the time it was looked at */
  end: number;
  title: string;
  /** what sort of time: an activity's group for Now, a step's kind for plans */
  kind: string;
  /** "running" for what's on now; a step's status for plans; "done" for finished entries */
  status: string;
  emoji?: string;
  /** a colour as CSS, when the source has one */
  color?: string;
}
