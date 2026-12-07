/**
 * spec 15.2 – האווירה: מזג האוויר, שעת היום והעונה של הזמן המוצג נכנסים לטוקנים (styles/tokens.css)
 * דרך data-wx / data-tod / data-season על <html>. המעבר הדרגתי (@property).
 */
import type { Hour } from "@mabachutz/core/contracts";
import { ilParts } from "@mabachutz/core/time";

export type Wx = "sunny" | "cloudy" | "rain" | "cold" | "hot" | "dust";
export type Tod = "morning" | "noon" | "evening" | "night";
export type Season = "winter" | "spring" | "summer" | "autumn";

/** זריחה ושקיעה משוערות במרכז הארץ (שעון ישראל, שעות עשרוניות) – מספיק לאווירה */
export function sunTimes(ms: number): { rise: number; set: number } {
  const d = new Date(ms);
  const doy = Math.floor((ms - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400_000);
  const decl = -23.44 * Math.cos(((2 * Math.PI) / 365) * (doy + 10));
  const lat = (31.7 * Math.PI) / 180, dr = (decl * Math.PI) / 180;
  const ha = (Math.acos(Math.max(-1, Math.min(1, -Math.tan(lat) * Math.tan(dr)))) * 180) / Math.PI / 15;
  const { hour } = ilParts(d);
  const offset = (hour - d.getUTCHours() + 24) % 24; // 2 או 3 (שעון קיץ)
  const noon = 12 - 35.2 / 15 + offset; // צהרי שמש
  return { rise: noon - ha, set: noon + ha };
}

export function todOf(ms: number): Tod {
  const p = ilParts(new Date(ms));
  const h = p.hour + p.minute / 60;
  const { rise, set } = sunTimes(ms);
  if (h < rise - 0.4 || h >= set + 0.6) return "night";
  if (h < rise + 2.5) return "morning";
  if (h >= set - 1.5) return "evening";
  return "noon";
}

export function seasonOf(ms: number): Season {
  const m = Number(ilParts(new Date(ms)).date.slice(5, 7));
  return m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : m <= 9 ? "summer" : "autumn";
}

export function wxOf(h: Hour | undefined): Wx {
  if (!h) return "sunny";
  if (["rain", "heavy-rain", "thunder", "light-rain", "drizzle", "snow"].includes(h.code) && h.rainProb >= 35) return "rain";
  if (h.code === "dust") return "dust";
  if (h.feel >= 31) return "hot";
  if (h.feel <= 9) return "cold";
  if (h.cloud >= 60 || h.code === "cloudy" || h.code === "fog") return "cloudy";
  return "sunny";
}

const THEME: Record<Tod, string> = { morning: "#eceae6", noon: "#eceef0", evening: "#e4dcdc", night: "#0e0f12" };

export function applyAtmosphere(ms: number, h: Hour | undefined): void {
  const el = document.documentElement;
  const tod = todOf(ms), wx = wxOf(h), season = seasonOf(ms);
  if (el.dataset.tod !== tod) el.dataset.tod = tod;
  if (el.dataset.wx !== wx) el.dataset.wx = wx;
  if (el.dataset.season !== season) el.dataset.season = season;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME[tod]);
}
