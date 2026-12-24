// The ring by itself: the laptop app's small ring window (shown by the global shortcut, the tray
// or `jono-dash --ring`), or ring.html in any browser for trying it out.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/red-hat-display/700.css";
import "@fontsource/red-hat-text/400.css";
import "@fontsource/red-hat-text/600.css";
import "@fontsource/dm-serif-display/400.css";
import "@fontsource-variable/dm-sans/wght.css";
import "./styles/themes.css";
import { desktopFetch, hideWindow, isDesktop, onRingOpen } from "./desktop.ts";
import { hubClient } from "./hub/client.ts";
import { RingView } from "./ring/ring.ts";

const hub = hubClient(desktopFetch());
const closed = document.getElementById("closed")!;
const app = isDesktop();

const ring = new RingView(document.body, {
  hub, standalone: true,
  onClose: () => {
    if (app) hideWindow();
    else closed.hidden = false;
  },
});

function show() {
  closed.hidden = true;
  // the theme may have changed in the dashboard meanwhile
  try {
    const t = localStorage.getItem("jonodash:theme"), l = localStorage.getItem("jonodash:look");
    if (t) document.documentElement.dataset.theme = t;
    if (l) document.documentElement.dataset.look = l;
  } catch { /* defaults */ }
  ring.open();
}

if (app) {
  onRingOpen(show);
  // clicking anywhere else closes it, like any popup
  window.addEventListener("blur", () => { if (ring.isOpen) ring.close(); });
} else {
  document.addEventListener("keydown", (e) => { if (!ring.isOpen && (e.key === "n" || e.key === "N")) show(); });
  closed.addEventListener("click", show);
}
show();
// sends what's waiting even when the ring isn't used for a while
setInterval(() => { if (hub.view().waiting) hub.sync(); }, 60_000);
