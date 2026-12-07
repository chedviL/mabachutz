/**
 * יצירת עולם בדיקה: אותו פלט בדיוק כמו הצינור (build.ts), מנתונים סינתטיים.
 * CLI: npm run worlds  ← data/worlds/{id}/v1/ + data/worlds/index.json
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type Hour, type Observation, type Place, cellCenter, cellIdFor, closedWindows, ilParts, ilToDate, nextShabbatTimes } from "@mabachutz/core";
import { type RunOutput, buildCell, buildGrid, buildScan, gridMeta } from "../build.js";
import type { Raw } from "../open-meteo.js";
import { WORLDS, type WorldDef } from "./defs.js";
import { type CellGeo, hourAt } from "./model.js";

export { WORLDS, type WorldDef } from "./defs.js";

export type Sources = { places: Place[]; elev: Record<string, number>; outline: string };

export async function loadSources(root: string): Promise<Sources> {
  const raw: Omit<Place, "cell">[] = JSON.parse(await readFile(join(root, "data/sources/places.json"), "utf8"));
  const elev: Record<string, number> = JSON.parse(await readFile(join(root, "data/sources/elevations.json"), "utf8")).cells;
  return { places: raw.map((p) => ({ ...p, cell: cellIdFor(p.lat, p.lon) })), elev, outline: await readFile(join(root, "data/sources/israel-outline.json"), "utf8") };
}

function rawFor(def: WorldDef, geos: CellGeo[], now: Date, opts: Parameters<typeof hourAt>[3] = {}): Raw[] {
  const start = ilToDate(ilParts(new Date(now.getTime() - 86400_000)).date, 0).getTime();
  const end = now.getTime() + 7 * 86400_000;
  return geos.map((g) => {
    const hours: Hour[] = [];
    for (let ms = start; ms <= end; ms += 3600_000) hours.push(hourAt(def, g, ms, opts));
    return { id: g.id, lat: g.lat, lon: g.lon, elev: g.elev, hours };
  });
}

export function generateWorld(def: WorldDef, src: Sources): RunOutput & { now: Date } {
  const now = new Date(def.clock);
  const geos: CellGeo[] = Object.entries(src.elev).map(([id, elev]) => ({ id, elev, ...cellCenter(id) }));
  const raw = rawFor(def, geos, now);
  const prevNow = new Date(now.getTime() - 3 * 3600_000);
  const prevRaw = rawFor(def, geos, prevNow, { frontShiftH: def.prev.frontShiftH, dayShift: { 1: def.prev.tomorrowShift } });
  const run = new Date(now.getTime() - 60 * 60_000).toISOString(); // התחזית "עודכנה" לפני שעה

  // תחנות מדידה: בערים, עם הטיה קבועה מול התחזית
  const obsAt = new Date(now.getTime() - 15 * 60_000);
  const obs: Observation[] = src.places.filter((p) => p.kind === "city").map((p, i) => {
    const h = hourAt(def, { id: p.cell, lat: p.lat, lon: p.lon, elev: src.elev[p.cell] ?? 0 }, obsAt.getTime());
    return { id: 1000 + i, name: p.name, lat: p.lat + 0.01, lon: p.lon + 0.01, at: obsAt.toISOString(), t: Math.round((h.t + def.obsBias) * 10) / 10, rh: h.rh, wind: h.wind, windDir: h.windDir, rain: h.rain };
  });

  return {
    now,
    cells: raw.map((r) => buildCell(r, now)),
    prev: prevRaw.map((r) => buildCell(r, prevNow)),
    grid: buildGrid(raw, now),
    scan: buildScan(raw, now, run),
    places: src.places,
    outline: src.outline,
    obs,
    meta: {
      run,
      sources: [{ id: "open-meteo", updated: run, kind: "forecast" }, { id: "ims", updated: obsAt.toISOString(), kind: "observation" }],
      grid: gridMeta(), cells: raw.map((r) => r.id),
      closed: closedWindows(new Date(now.getTime() - 2 * 86400_000), new Date(now.getTime() + 21 * 86400_000)),
      alerts: [], stale: false, shabbat: nextShabbatTimes(now),
    },
  };
}

export const worldIndex = () => WORLDS.map(({ id, label, description, clock }) => ({ id, label, description, clock }));
