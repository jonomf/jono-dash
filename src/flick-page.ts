// Flick by itself, as big as the screen allows: for an iPad's home screen, or a window kept open.
import { $, hub, start, syncLine } from "./frame.ts";
import { FlickView } from "./flick/view.ts";

const flick = new FlickView($("#flick"), { hub, connect: () => { location.href = "./#settings"; } });
$("#flickSettings").addEventListener("click", () => flick.settings());
$("#sync").addEventListener("click", () => { if (hub.view().connected) hub.sync(); else location.href = "./#settings"; });
start(() => { syncLine(hub.view(), Date.now()); flick.draw(); });
