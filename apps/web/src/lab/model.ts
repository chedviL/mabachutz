/**
 * מודל הדגמה דטרמיניסטי – מקור אחד לכל הנתונים במעבדה:
 * המפה, חלון המקום, התשובות והכרטיסים מחושבים מאותן פונקציות, כך שהמספרים תואמים
 * בין רכיבים ובין כיוונים. זו **לא** תחזית – רק נתונים סבירים לצורכי עיצוב.
 */
import { elevAt, fbm } from "./map/relief";
import type { Season, Wx } from "./state";

export type Ctx = { wx: Wx; season: Season; nowH: number };

const MEAN: Record<Season, number> = { winter: 10, spring: 18, summer: 25, autumn: 20 };
const WX_ADJ: Record<Wx, number> = { sunny: 1.5, cloudy: -1, rain: -2, cold: -5, hot: 7, dust: 4 };
const AMP: Record<Wx, number> = { sunny: 5.5, cloudy: 4, rain: 2.2, cold: 5, hot: 6.5, dust: 5 };
/** סטייה יומית (d = ‎-1 … 6) */
const DRIFT: Record<Wx, number[]> = {
  sunny: [-1, 0, 1, 0.5, -0.5, 0, 1.5, 2],
  cloudy: [1, 0, -0.5, 1, 2, 1, 0, -1],
  rain: [2.5, 0, 1.5, 0.5, -1, 1, 2, 2.5],
  cold: [4, 0, 1, 2.5, 3.5, 3, 2, 1],
  hot: [-2, 0, 0.5, -1.5, -3, -4, -3, -2],
  dust: [-3, 0, -1, -4, -5, -5, -4, -3],
};
const COVER: Record<Wx, number> = { sunny: 0.08, cloudy: 0.5, rain: 0.85, cold: 0.15, hot: 0.04, dust: 0.25 };
const WIND: Record<Wx, number> = { sunny: 10, cloudy: 13, rain: 26, cold: 18, hot: 15, dust: 32 };

export const J_LAT = 31.778, J_LON = 35.225;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function drift(wx: Wx, a: number): number {
  const d = a / 24, i = Math.floor(d), f = d - i;
  const arr = DRIFT[wx], at = (k: number) => arr[Math.min(arr.length - 1, Math.max(0, k + 1))]!;
  return at(i) + (at(i + 1) - at(i)) * smooth(0, 1, f);
}

/** טמפרטורה בירושלים, לפי שעה מוחלטת (שעות מחצות היום) */
export function tJ(c: Ctx, a: number): number {
  const h = ((a % 24) + 24) % 24;
  return MEAN[c.season] + WX_ADJ[c.wx] + drift(c.wx, a) + AMP[c.wx] * Math.cos((2 * Math.PI * (h - 14.5)) / 24);
}

function bump(a: number, s: number, e: number, peak: number): number {
  return peak * smooth(s - 1.5, s + 1, a) * (1 - smooth(e - 1, e + 1.5, a)) * (0.78 + 0.22 * Math.sin(a * 1.3));
}
/** גשם בירושלים (מ"מ לשעה) */
export function rJ(c: Ctx, a: number): number {
  const n = c.nowH;
  switch (c.wx) {
    case "rain": return bump(a, n - 8, n + 3.5, 2.6) + bump(a, 58, 65, 1.3) + bump(a, -14, -9, 0.8);
    case "cloudy": return bump(a, 39, 42, 0.3);
    case "cold": return bump(a, 76, 81, 0.6);
    default: return 0;
  }
}

/** תיקון מקום: גובה וקו רוחב */
export function placeOffset(lat: number, lon: number): number {
  return 0.0065 * (elevAt(J_LAT, J_LON) - elevAt(lat, lon)) + 0.6 * (J_LAT - lat);
}
const delay = (lon: number) => (lon - J_LON) / 0.12;
const southDry = (lat: number) => smooth(30.6, 31.7, lat);

export function tAt(c: Ctx, lat: number, lon: number, a: number): number { return tJ(c, a) + placeOffset(lat, lon); }
/** גשם במקום – הגשם נע ממערב למזרח */
export function rainAt(c: Ctx, lat: number, lon: number, a: number): number { return rJ(c, a - delay(lon)) * southDry(lat); }
/** גשם לשכבה במפה – עם שונות מקומית */
export function rainField(c: Ctx, lat: number, lon: number, a: number): number {
  const v = rainAt(c, lat, lon, a);
  if (v <= 0.01) return 0;
  return v * (0.35 + 1.1 * fbm(lon * 4.2 - a * 0.06, lat * 4.2 + a * 0.02));
}
export function cloudAt(c: Ctx, lat: number, lon: number, a: number): number {
  return clamp01(COVER[c.wx] + (fbm(lon * 3 - a * 0.05, lat * 3, 3) - 0.5) * 0.9 + rainAt(c, lat, lon, a) * 0.35);
}
export function dustAt(c: Ctx, lat: number, lon: number, a: number): number {
  if (c.wx !== "dust") return 0.03 * fbm(lon * 3, lat * 3);
  return clamp01(0.4 + 0.4 * (1 - smooth(29.8, 32.8, lat)) + (fbm(lon * 2.5 - a * 0.08, lat * 2.5) - 0.5) * 0.5);
}
export function windAt(c: Ctx, a: number): number {
  return Math.round(WIND[c.wx] * (0.8 + 0.3 * Math.sin(a / 5)));
}
export function feelOf(t: number, wind: number): number {
  let f = t;
  if (t < 18) f -= (wind / 10) * 1.1;
  if (t > 27) f += (t - 27) * 0.35;
  return Math.round(f * 10) / 10;
}

export type Code =
  | "clear" | "clear-night" | "partly" | "partly-night" | "cloudy" | "drizzle" | "rain" | "heavy-rain"
  | "thunder" | "fog" | "dust" | "hot" | "frost" | "wind";

export function codeOf(c: Ctx, t: number, rain: number, cloud: number, h: number): Code {
  const night = h < 5.5 || h >= 18.5;
  if (rain >= 2.2) return "heavy-rain";
  if (rain >= 0.6) return "rain";
  if (rain >= 0.12) return "drizzle";
  if (c.wx === "dust") return "dust";
  if (t >= 33) return "hot";
  if (t <= 3) return "frost";
  if (cloud > 0.72) return "cloudy";
  if (cloud > 0.32) return night ? "partly-night" : "partly";
  return night ? "clear-night" : "clear";
}
