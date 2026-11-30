// Toggle the spike-only "debug" view in manifest.json.
//   node scripts/manifest-debug.mjs on   -> add view (use with `npm run build:debug`)
//   node scripts/manifest-debug.mjs off  -> remove view (release builds)
import { readFileSync, writeFileSync } from "node:fs";

const mode = process.argv[2];
if (mode !== "on" && mode !== "off") {
  console.error("usage: manifest-debug.mjs on|off");
  process.exit(2);
}
const file = new URL("../manifest.json", import.meta.url);
const m = JSON.parse(readFileSync(file, "utf8"));
m.ui.views = m.ui.views.filter((v) => v.name !== "debug");
if (mode === "on") {
  m.ui.views.push({
    name: "debug",
    title: "Brief2Deck Spike",
    entry: "debug.html",
    min_size: { w: 640, h: 480 },
    default_size: { w: 960, h: 720 },
  });
}
writeFileSync(file, JSON.stringify(m, null, 2) + "\n");
console.log(`debug view ${mode}`);
