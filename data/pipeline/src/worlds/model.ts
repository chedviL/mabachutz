/**
 * מודל פיזיקלי פשוט ודטרמיניסטי לעולמות הבדיקה. לא תחזית – רק עולם עקבי:
 * גובה (‎-0.65° ל-100 מ'), מרחק מהחוף (משרעת יומית, לחות, בריזה), דרום מדברי, חזיתות נעות ממערב, רוח, מורגש.
 */
import { type Hour, type WeatherCode, ilParts } from "@mabachutz/core";
import type { WorldDef } from "./defs.js";

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** קו החוף (קירוב) לפי קו רוחב */
function coastLon(lat: number): number {
  const pts: [number, number][] = [[29.5, 34.9], [31.0, 34.25], [31.6, 34.5], [32.0, 34.75], [32.5, 34.88], [33.0, 35.07], [33.4, 35.1]];
  for (let i = 1; i < pts.length; i++) {
    const [a, x] = pts[i - 1]!, [b, y] = pts[i]!;
    if (lat <= b) return x + ((y - x) * (lat - a)) / (b - a);
  }
  return 35.1;
}

/** רעש קטן ויציב לפי מזהה ושעה */
function noise(id: string, k: number): number {
  let h = 2166136261;
  for (const c of `${id}|${k}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000 - 0.5;
}

/** טמפרטורה מורגשת – הנוסחה האוסטרלית (Steadman), כמו ב-Open-Meteo */
export function apparent(t: number, rh: number, windKmh: number): number {
  const e = (rh / 100) * 6.105 * Math.exp((17.27 * t) / (237.7 + t));
  return t + 0.33 * e - 0.7 * (windKmh / 3.6) - 4;
}

export type CellGeo = { id: string; lat: number; lon: number; elev: number };

export function hourAt(def: WorldDef, g: CellGeo, ms: number, opts: { frontShiftH?: number; dayShift?: Record<number, number> } = {}): Hour {
  const clockDate = ilParts(new Date(def.clock)).date;
  const p = ilParts(new Date(ms));
  const dayIdx = Math.round((Date.parse(`${p.date}T12:00:00Z`) - Date.parse(`${clockDate}T12:00:00Z`)) / 86400_000);
  const hour = p.hour + p.minute / 60;
  const inland = Math.max(0, (g.lon - coastLon(g.lat)) * 94);
  const south = clamp((31.3 - g.lat) / 1.5, 0, 1);
  const cont = 0.6 + 0.4 * Math.min(1, inland / 40) + 0.3 * south;

  // ---- חזיתות ----
  let rain = 0, near = 0, cool = 0, frontWind = 0;
  for (const f of def.fronts) {
    const x = inland + (32.3 - g.lat) * 111 * 0.35; // חזית נעה ממערב-צפון-מערב
    const arrive = Date.parse(f.start) + ((opts.frontShiftH ?? 0) * 3600_000) + (x / f.speedKmh) * 3600_000;
    const u = (ms - arrive) / (f.durationH * 3600_000);
    const k = Math.pow(clamp((g.lat - 30.6) / 2.0, 0, 1), 1.2) * (g.elev > 500 ? 1.25 : 1);
    if (u >= 0 && u <= 1) {
      rain += f.maxMm * k * Math.sin(Math.PI * u) * (0.85 + 0.3 * (noise(g.id, Math.floor(ms / 3600_000)) + 0.5));
      frontWind += 14 * Math.sin(Math.PI * u);
    }
    near = Math.max(near, clamp(1 - Math.min(Math.abs(u + 0.15), Math.abs(u - 1.15)) * 3, 0, 1), u >= 0 && u <= 1 ? 1 : 0);
    if (u > 0) cool += f.cool * clamp(u * 2, 0, 1) * clamp(2.5 - u, 0, 1);
  }
  if (rain < 0.05) rain = 0;

  // ---- טמפרטורה ----
  const mean = (def.seaMean[clamp(dayIdx + 1, 0, def.seaMean.length - 1)] ?? 18) + (opts.dayShift?.[dayIdx] ?? 0);
  const diurnal = Math.cos((2 * Math.PI * (hour - 14)) / 24);
  const cloudDamp = rain > 0 ? 0.4 : 1;
  const t = mean - 0.0065 * g.elev + 1.6 * south - 0.5 * (g.lat - 31.8) + def.amp * cont * diurnal * cloudDamp - cool + noise(g.id, ms / 3600_000) * 0.4;

  // ---- רוח ----
  const aft = clamp(Math.sin((Math.PI * (hour - 9)) / 10), 0, 1);
  // רוח חלשה יותר בלילה ובבוקר, מתחזקת אחה"צ
  const wind = Math.max(2, def.wind.base * (0.6 + 0.4 * aft) + def.wind.afternoon * aft + frontWind + g.elev * 0.004 - inland * 0.05 + noise(g.id, ms / 7200_000) * 4);
  const windDir = (def.wind.dir + noise(g.id, 7) * 30 + 360) % 360;

  // ---- לחות, עננים ----
  const rh = clamp(def.rh + 15 * Math.exp(-inland / 15) - 20 * south - 12 * diurnal + (rain > 0 ? 25 : near * 10), 8, 99);
  const cloud = clamp(rain > 0 ? 95 : def.cloud + near * 45 + noise(g.id, 3) * 10, 0, 100);
  const rainProb = Math.round(clamp(rain > 0 ? 55 + Math.min(40, rain * 15) : near * 45 + (def.cloud > 40 ? 5 : 0), 0, 100));

  const dust = def.dustDays?.includes(dayIdx) && hour >= 7 && hour <= 20;
  const code: WeatherCode = rain >= 4 ? "thunder" : rain >= 2 ? "heavy-rain" : rain >= 0.8 ? "rain" : rain >= 0.3 ? "light-rain" : rain > 0 ? "drizzle"
    : dust ? "dust" : cloud > 85 ? "cloudy" : cloud > 35 ? "partly-cloudy" : "clear";
  const sun = clamp(Math.sin((Math.PI * (hour - 6)) / 12), 0, 1);
  const uv = Math.round(sun * (8 - 4 * (def.seaMean[1]! < 16 ? 1 : 0)) * (1 - cloud / 140) * 10) / 10;

  return {
    at: new Date(ms).toISOString(),
    t, feel: apparent(t, rh, wind) + 2.5 * sun * (1 - cloud / 100), rh: Math.round(rh), rain: Math.round(rain * 10) / 10, rainProb,
    wind: Math.round(wind), windDir: Math.round(windDir), cloud: Math.round(cloud), uv: Math.max(0, uv), code,
  };
}
