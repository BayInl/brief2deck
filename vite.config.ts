import { defineConfig } from "vitest/config";
import preact from "@preact/preset-vite";
import { resolve } from "node:path";

const __dirname = import.meta.dirname;

// The Anna host serves the bundle from /anna-apps/<slug>/<version>/ inside a
// sandboxed iframe (opaque origin, strict CSP: no inline script, no eval).
// - base "./" keeps every asset URL relative to index.html.
// - the debug entry is only built when ANNA_DEBUG=1 (spike / working draft);
//   release builds never contain it.
const debug = process.env.ANNA_DEBUG === "1";

export default defineConfig({
  root: resolve(__dirname, "web"),
  base: "./",
  plugins: [
    preact(),
    {
      // Stylesheets don't need CORS mode; dropping `crossorigin` avoids a
      // failed load if the bundle host omits Access-Control-Allow-Origin for CSS.
      name: "strip-css-crossorigin",
      transformIndexHtml: (html) => html.replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"'),
    },
  ],
  define: {
    __ANNA_DEBUG__: JSON.stringify(debug),
  },
  build: {
    outDir: resolve(__dirname, "bundle"),
    emptyOutDir: true,
    target: "es2022",
    modulePreload: { polyfill: false },
    sourcemap: false,
    rollupOptions: {
      // Keep each entry (index / debug) in its own chunk — merging entries into one chunk runs both
      // entry modules' top-level render code. Only vendor code is grouped; pptxgenjs stays lazy.
      output: {
        manualChunks: (id) => (id.includes("node_modules/pptxgenjs") || id.includes("node_modules/jszip") ? "pptxgen" : id.includes("node_modules") ? "vendor" : undefined),
      },
      input: {
        index: resolve(__dirname, "web/index.html"),
        ...(debug ? { debug: resolve(__dirname, "web/debug.html") } : {}),
      },
    },
  },
  test: {
    root: __dirname,
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    environment: "node",
  },
});
