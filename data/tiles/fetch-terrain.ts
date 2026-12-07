/**
 * אריחי גובה לישראל (terrarium) – הורדה חד־פעמית מהמאגר הפתוח של AWS (Terrain Tiles, Mapzen/SRTM)
 * ואחסון אצלנו, כדי שהדפדפן יטען אותם מהדומיין שלנו בלבד (נטפרי, כלל 2).
 * הרצה: npx tsx data/tiles/fetch-terrain.ts   ← כותב ל-data/tiles/terrain/{z}/{x}/{y}.png (לא נכנס ל-git)
 * ב-CI: נשמר במטמון (actions/cache) לפי גרסת הסקריפט.
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "terrain");
const SRC = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
/** [lon0, lat0, lon1, lat1] – ישראל עם שוליים לרמת הגולן, לסיני הצפונית ולירדן (לתבליט שלא נחתך בגבול) */
const BBOX = [33.9, 29.2, 36.2, 33.6] as const;
export const TERRAIN_MIN_Z = 5;
export const TERRAIN_MAX_Z = 10;

const tx = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const ty = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

const jobs: [number, number, number][] = [];
for (let z = TERRAIN_MIN_Z; z <= TERRAIN_MAX_Z; z++) {
  for (let x = tx(BBOX[0], z); x <= tx(BBOX[2], z); x++) for (let y = ty(BBOX[3], z); y <= ty(BBOX[1], z); y++) jobs.push([z, x, y]);
}
let bytes = 0, done = 0, skipped = 0;
async function one([z, x, y]: [number, number, number]) {
  const p = join(OUT, String(z), String(x), `${y}.png`);
  if (existsSync(p)) { skipped++; return; }
  for (let a = 0; a < 4; a++) {
    try {
      const r = await fetch(`${SRC}/${z}/${x}/${y}.png`, { signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(String(r.status));
      const b = Buffer.from(await r.arrayBuffer());
      await mkdir(dirname(p), { recursive: true });
      await writeFile(p, b);
      bytes += b.length; done++;
      return;
    } catch (e) { if (a === 3) throw e; await new Promise((r) => setTimeout(r, 1000 * (a + 1))); }
  }
}
const q = [...jobs];
await Promise.all(Array.from({ length: 8 }, async () => { while (q.length) await one(q.shift()!); }));
console.log(`terrain: ${jobs.length} tiles (${done} new, ${skipped} cached), ${(bytes / 1e6).toFixed(1)}MB downloaded → ${OUT}`);
