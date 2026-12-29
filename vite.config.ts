import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig, type Plugin } from "vite";

/** Writes dist/sw.js with the list of every built file (the app shell) and a version from their contents. */
function serviceWorker(): Plugin {
  let outDir = "dist";
  return {
    name: "jono-dash-sw",
    apply: "build",
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const files: string[] = [];
      const walk = (d: string) => {
        for (const f of readdirSync(d)) {
          const p = join(d, f);
          if (statSync(p).isDirectory()) walk(p);
          else if (f !== "sw.js" && !f.endsWith(".map")) files.push(relative(outDir, p).split("\\").join("/"));
        }
      };
      walk(outDir);
      files.sort();
      // fonts: only the latin .woff2 files are needed up front; other subsets are cached when used
      const shell = files.filter((f) => !/\.woff$/.test(f) && (!/\.woff2$/.test(f) || /-latin-(?!ext)/.test(f)));
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const list = ["./", ...shell.map((f) => `./${f}`)];
      const src = readFileSync("sw/sw.template.js", "utf8")
        .replace("__VERSION__", hash.digest("hex").slice(0, 12))
        .replace("__FILES__", JSON.stringify(list, null, 2));
      writeFileSync(join(outDir, "sw.js"), src);
    },
  };
}

export default defineConfig({
  // relative paths: served from https://<user>.github.io/jono-dash/ or anywhere else
  base: "./",
  plugins: [serviceWorker()],
  build: {
    target: "es2022", sourcemap: false,
    // the dashboard, its pages, and the doing ring by itself (the laptop app's ring window)
    rolldownOptions: { input: ["index.html", "movies.html", "cooking.html", "trips.html", "inventory.html", "books.html", "day.html", "flick.html", "ring.html"] },
  },
});
