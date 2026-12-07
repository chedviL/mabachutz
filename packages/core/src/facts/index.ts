/**
 * יחידות האמת של היועץ (docs/advisor-design.md סעיף 4.1, 17).
 * עובדה = ערך עם מקום, זמן, מדד, סוג ומקור. החלטה = תוצאה של כלל דטרמיניסטי. סדרה = ערכים לאורך זמן.
 * כאן רק טיפוסים ופונקציות טהורות; ההרכבה לתמונת מצב – ב-packages/advisor/src/v2.
 */
import type { Hour } from "../contracts/index.js";
import { hhmm, ilParts } from "../time/index.js";

export type FactKind = "forecast" | "observation" | "estimate";
export type Metric =
  | "temp" | "feel" | "rain_mm" | "rain_prob" | "wind" | "gust" | "wind_dir" | "rh" | "cloud" | "uv"
  | "min" | "max" | "time" | "delta" | "duration" | "sky" | "distance";

export type Fact = {
  id: string;
  metric: Metric;
  value: number | string;
  unit: "°" | "%" | "mm" | "קמ\"ש" | "ק\"מ" | "";
  place: string;
  placeName: string;
  at?: string;
  from?: string;
  to?: string;
  kind: FactKind;
  source: string;
  updated: string;
  /** ניסוח מוכן, למשל "בעוד כשעתיים", "מזרחית" */
  label?: string;
  /** מה העובדה מתארת, בקצרה: "מורגש בשעה הקרה בטווח" */
  note?: string;
};

export type DecisionType = "clothing" | "umbrella" | "window" | "go_or_wait" | "best_place" | "trend" | "rain_next" | "comfort" | "warmer";
export type Confidence = "high" | "medium" | "low";

export type Decision = {
  id: string;
  type: DecisionType;
  value: string;
  text: string;
  because: string[];
  place: string;
  placeName: string;
  from?: string;
  to?: string;
  confidence: Confidence;
  kind: "estimate";
};

export type Series = {
  id: string;
  metric: Metric;
  unit: Fact["unit"];
  place: string;
  placeName: string;
  points: { at: string; v: number }[];
  kind: FactKind;
  source: string;
  updated: string;
};

// ---------- מילים למצב (17.4 – "יחסים מחושבים") ----------

const DIRS = ["צפונית", "צפון־מזרחית", "מזרחית", "דרום־מזרחית", "דרומית", "דרום־מערבית", "מערבית", "צפון־מערבית"];
/** כיוון רוח מטאורולוגי (מאיפה נושבת) ← מילה */
export function dirWord(deg: number): string {
  return DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;
}

export function windWord(kmh: number): string {
  return kmh < 12 ? "חלשה" : kmh < 25 ? "בינונית" : kmh < 40 ? "חזקה" : "חזקה מאוד";
}

export function rhWord(rh: number): string | null {
  return rh < 35 ? "יבש" : rh > 80 ? "לח" : null;
}

export function feelWord(f: number): string {
  return f < 8 ? "קר מאוד" : f < 14 ? "קר" : f < 19 ? "קריר" : f < 26 ? "נעים" : f < 31 ? "חם" : "חם מאוד";
}

/** "בעוד כשעתיים" / "בעוד כ-40 דקות" – משך במילים, מעוגל */
export function inWords(fromMs: number, toMs: number): string {
  const min = Math.round((toMs - fromMs) / 60_000);
  if (min <= 10) return "עכשיו";
  if (min < 50) return `בעוד כ-${Math.round(min / 10) * 10} דקות`;
  const h = Math.round(min / 60);
  if (h === 1) return "בעוד כשעה";
  if (h === 2) return "בעוד כשעתיים";
  return `בעוד כ-${h} שעות`;
}

/** שעת שיא ושפל של מדד בטווח */
export function peakLow(hours: Hour[], key: "t" | "feel" | "wind" | "rainProb"): { max: Hour; min: Hour } | null {
  if (!hours.length) return null;
  let max = hours[0]!, min = hours[0]!;
  for (const h of hours) { if (h[key] > max[key]) max = h; if (h[key] < min[key]) min = h; }
  return { max, min };
}

/** מגמת רוח בטווח: מתחזקת / נחלשת / יציבה */
export function windTrend(hours: Hour[]): "מתחזקת" | "נחלשת" | null {
  if (hours.length < 4) return null;
  const a = hours.slice(0, 3).reduce((s, h) => s + h.wind, 0) / 3;
  const pl = peakLow(hours, "wind")!;
  if (pl.max.wind - a >= 12) return "מתחזקת";
  if (a - hours.slice(-3).reduce((s, h) => s + h.wind, 0) / 3 >= 12) return "נחלשת";
  return null;
}

/** שעות בטווח (כולל חצי שעה אחורה, כמו בכלים הקיימים) */
export function hoursIn(hours: Hour[], from: string, to: string): Hour[] {
  const a = Date.parse(from) - 30 * 60_000, b = Date.parse(to);
  return hours.filter((h) => { const t = Date.parse(h.at); return t >= a && t <= b; });
}

export const isWetHour = (h: Hour) => h.rain >= 0.1 && h.rainProb >= 40;

/** אפיזודות גשם בטווח: רצפים של שעות רטובות (פער של שעה אחת לא שובר רצף) */
export function rainEpisodes(hours: Hour[]): { from: string; to: string; mm: number; maxProb: number }[] {
  const out: { from: string; to: string; mm: number; maxProb: number }[] = [];
  let cur: Hour[] = [], dry = 0;
  const flush = () => {
    if (!cur.length) return;
    out.push({ from: cur[0]!.at, to: new Date(Date.parse(cur.at(-1)!.at) + 3600_000).toISOString(), mm: Math.round(cur.reduce((s, h) => s + h.rain, 0) * 10) / 10, maxProb: Math.max(...cur.map((h) => h.rainProb)) });
    cur = [];
  };
  for (const h of hours) {
    if (isWetHour(h)) { cur.push(h); dry = 0; }
    else if (cur.length && ++dry > 1) flush();
  }
  flush();
  return out;
}

/** תיאור קצר של שעה לצורך הצגה למודל: "08:00" */
export const hourLabel = (iso: string) => hhmm(iso);
export const sameDay = (a: string, b: string) => ilParts(new Date(a)).date === ilParts(new Date(b)).date;
