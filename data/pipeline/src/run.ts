/**
 * צינור הנתונים – אבטיפוס שלב 0 (docs/architecture.md סעיף 7).
 * guard → fetch → compute → validate → write. הפרסום ל-R2 יתווסף אחרי בחירת החשבון.
 * החישוב והכתיבה – ב-build.ts (משותפים לעולמות הבדיקה).
 * הרצה: npm run data   [--force לעקיפת בדיקת שבת בבדיקות] [--places-only]
 */
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Alert, type Cell, type Observation, type Place, cellCenter, cellIdFor, closedWindows, isClosed, ISRAEL_BBOX, GRID_STEP, nextShabbatTimes } from "@mabachutz/core";
import { KeyPool, imsTokens, loadEnv } from "@mabachutz/core/node-env";
import { buildCell, buildGrid, buildScan, gridMeta, writeRun } from "./build.js";
import { fetchAlerts } from "./alerts.js";
import { fetchObservations } from "./ims.js";
import { fetchForecast } from "./open-meteo.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = join(ROOT, "data/out/v1");
const force = process.argv.includes("--force");
loadEnv(ROOT);

// ---- guard (spec 13) ----
const now = new Date();
const closed = closedWindows(new Date(now.getTime() - 2 * 86400_000), new Date(now.getTime() + 21 * 86400_000));
if (isClosed(now, closed) && !force) {
  console.log("שבת/חג – הצינור לא רץ.");
  process.exit(0);
}

// ---- cells ----
const outlineSrc = JSON.parse(await readFile(join(ROOT, "data/sources/israel-outline.json"), "utf8"));
/** בחירת התאים – לפי הקו המקורב (יציבות רשימת התאים); למפה – הקו המדויק (data/tiles/build-coast.ts) */
const outline: [number, number][] = (outlineSrc.coarse ?? outlineSrc).lonlat;
const outlineText = JSON.stringify({ lonlat: outlineSrc.lonlat, water: outlineSrc.water, ...(outlineSrc.sea ? { sea: outlineSrc.sea } : {}) });
function inside(lon: number, lat: number): boolean {
  let c = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i]!, [xj, yj] = outline[j]!;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const ids = new Set<string>();
const [w, s, e, n] = ISRAEL_BBOX;
for (let lat = s; lat <= n; lat += GRID_STEP) for (let lon = w; lon <= e; lon += GRID_STEP) {
  const id = cellIdFor(lat, lon), c = cellCenter(id);
  if (inside(c.lon, c.lat)) ids.add(id);
}
const rawPlaces: Omit<Place, "cell">[] = JSON.parse(await readFile(join(ROOT, "data/sources/places.json"), "utf8"));
const places: Place[] = rawPlaces.map((p) => ({ ...p, cell: cellIdFor(p.lat, p.lon) }));
for (const p of places) ids.add(p.cell); // כל ישוב חייב תא

const onlyPlaces = process.argv.includes("--places-only");
const cellIds = onlyPlaces ? [...new Set(places.map((p) => p.cell))] : [...ids];
console.log(`תאים: ${cellIds.length}${onlyPlaces ? " (רק תאי ישובים)" : ""}`);

// ---- fetch ----
const t0 = Date.now();
const raw = await fetchForecast(cellIds.map((id) => ({ id, ...cellCenter(id) })));
console.log(`Open-Meteo: ${raw.length} נקודות ב-${((Date.now() - t0) / 1000).toFixed(1)} שנ'`);

// ---- compute + validate ----
const cells: Cell[] = [];
let bad = 0;
for (const r of raw) {
  try { cells.push(buildCell(r, now)); } catch (err) { bad++; console.error(r.id, (err as Error).message.slice(0, 200)); }
}
if (bad > raw.length * 0.05) { console.error(`${bad} תאים פגומים – לא מפרסמים`); process.exit(1); }
const good = new Set(cells.map((c) => c.id));
const okRaw = raw.filter((r) => good.has(r.id));

// ---- מדידות IMS (רשות – כשל לא עוצר את הריצה) ----
const sources: { id: string; updated: string; kind: "forecast" | "observation" }[] = [{ id: "open-meteo", updated: now.toISOString(), kind: "forecast" }];
let obs: Observation[] | null = null;
const tokens = imsTokens();
if (tokens.length) {
  try {
    obs = await new KeyPool(tokens).use((t) => fetchObservations(t));
    const latest = obs.reduce((m, o) => (o.at > m ? o.at : m), "");
    if (latest) sources.push({ id: "ims", updated: latest, kind: "observation" });
    console.log(`IMS: ${obs.length} תחנות עם מדידה עדכנית`);
  } catch (err) { console.warn("IMS נכשל:", (err as Error).message); }
} else console.log("IMS: אין טוקן – מדלגים");

// ---- אזהרות רשמיות (10.11) – כשל לא עוצר את הריצה, אבל מסומן במפורש ----
let alerts: Alert[] = [];
let alertsOk = false;
try { alerts = await fetchAlerts(now); alertsOk = true; console.log(`אזהרות רשמיות: ${alerts.length} בתוקף`); }
catch (err) { console.warn("אזהרות רשמיות לא זמינות:", (err as Error).message); }

const run = now.toISOString();
await writeRun(OUT, {
  cells, grid: buildGrid(okRaw, now), scan: buildScan(okRaw, now, run), places, outline: outlineText, obs,
  meta: { run, sources, grid: gridMeta(), cells: cells.map((c) => c.id), closed, alerts, alertsOk, stale: false, shabbat: nextShabbatTimes(now) },
});
console.log(`נכתב ל-${OUT}: ${cells.length} תאים, ${places.length} ישובים, ${closed.length} חלונות סגירה`);
