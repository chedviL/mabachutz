import { createReadStream, existsSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join, resolve } from "node:path";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** בפיתוח: מגיש את פלט הצינור (data/out) תחת /data – בייצור הקבצים מגיעים מ-R2 באותו נתיב */
const DATA = resolve(import.meta.dirname, "../../data/out");
/** אריחי גובה (data/tiles/fetch-terrain.ts) תחת /terrain – בייצור מועתקים לאתר עצמו (נטפרי) */
const TERRAIN = resolve(import.meta.dirname, "../../data/tiles/terrain");
/** מעבדה (פיתוח בלבד): עולמות הבדיקה מ-data/worlds תחת /lab-data */
const WORLDS = resolve(import.meta.dirname, "../../data/worlds");
function serveData(): Plugin {
  const make = (root: string) => (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const p = join(root, decodeURIComponent((req.url ?? "").split("?")[0] ?? ""));
    if (!p.startsWith(root) || !existsSync(p) || !statSync(p).isFile()) return next();
    res.setHeader("content-type", p.endsWith(".json") ? "application/json; charset=utf-8" : p.endsWith(".png") ? "image/png" : "application/octet-stream");
    res.setHeader("cache-control", "no-cache");
    createReadStream(p).pipe(res);
  };
  return {
    name: "serve-data",
    configureServer: (s) => { s.middlewares.use("/data", make(DATA)); s.middlewares.use("/terrain", make(TERRAIN)); s.middlewares.use("/lab-data", make(WORLDS)); },
    configurePreviewServer: (s) => { s.middlewares.use(`${BASE}data`, make(DATA)); s.middlewares.use(`${BASE}terrain`, make(TERRAIN)); },
  };
}

/** נתיב האתר: "/" בפיתוח; בפריסה ל-GitHub Pages – "/mabachutz/" (BASE_PATH) */
const BASE = process.env.BASE_PATH || "/";

const proxy = { "/api": `http://localhost:${process.env.API_PORT || 8787}` };

export default defineConfig({
  base: BASE,
  plugins: [react(), tailwind(), serveData()],
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy },
  // mail.html – דף הקישורים מהמיילים (12א). המעבדות (design-lab, mail-lab) לא נבנות לייצור
  build: { target: "es2022", chunkSizeWarningLimit: 1200, rollupOptions: { input: { main: resolve(import.meta.dirname, "index.html"), mail: resolve(import.meta.dirname, "mail.html") } } },
});
