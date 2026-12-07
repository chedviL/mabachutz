import type { Cell, Clothing, ClothingLevel, Day, Hour } from "../contracts/index.js";
import { DAY_PARTS, hhmm, ilParts } from "../time/index.js";
import { T } from "./thresholds.js";

export { T as THRESHOLDS } from "./thresholds.js";
export * from "./activity.js";

export type Profile = { kids?: boolean | undefined; cold?: "sensitive" | "normal" | "warm" | undefined };

const round = Math.round;

export const CLOTHING_LABEL: Record<ClothingLevel, string> = {
  summer: "לבוש קיצי קל",
  "thin-layer": "שכבה דקה",
  sweater: "סוודר",
  "light-coat": "מעיל קל",
  "warm-coat": "מעיל חם",
  "warm-coat-plus": "מעיל חם, כובע וכפפות",
};

/** 10.4 – המלצת לבוש לטווח שעות */
export function clothingFor(hours: Hour[], profile: Profile = {}): Clothing {
  if (hours.length === 0) return { level: "sweater", items: [], reason: "אין נתונים לטווח" };
  const feels = hours.map((h) => h.feel);
  const minFeel = Math.min(...feels), maxFeel = Math.max(...feels);
  const shift = T.coldShift[profile.cold ?? "normal"] + (profile.kids ? T.kidsShift : 0);
  const eff = minFeel - shift;
  const level = (T.clothing.find((c) => eff >= c.minFeel) ?? T.clothing[T.clothing.length - 1]!).level as ClothingLevel;

  const items: Clothing["items"] = [];
  const maxProb = Math.max(...hours.map((h) => h.rainProb));
  if (maxProb >= T.umbrellaProb) items.push("umbrella");
  if (Math.max(...hours.map((h) => h.uv)) >= T.sunHatUv) items.push("sun-hat");
  if (maxFeel - minFeel >= T.layersSpread) items.push("layers");
  if (profile.kids) items.push("kids-layers");

  const coldest = hours.find((h) => h.feel === minFeel)!;
  let reason = `מורגש ${round(minFeel)}° ב-${hhmm(coldest.at)}`;
  if (items.includes("layers")) reason += `, ועד ${round(maxFeel)}° בהמשך`;
  if (items.includes("umbrella")) reason += `. סיכוי לגשם עד ${round(maxProb)}%`;
  return { level, items, reason };
}

/** 10.2 – הסבר במילה כשהמורגשת רחוקה מהטמפרטורה */
export function feelExplain(h: Hour): string | null {
  const gap = h.feel - h.t;
  if (gap <= -T.feelGap) return h.wind >= 15 ? "מורגש קר יותר בגלל הרוח" : "מורגש קר יותר";
  if (gap >= T.feelGap) return h.rh >= 60 ? "מורגש חם יותר בגלל הלחות" : "מורגש חם יותר";
  return null;
}

/** 10.3 */
export function vsYesterday(today: Day, y: NonNullable<Cell["yesterday"]>): { diffMax: number; label: string } {
  const diff = today.max - y.max;
  const a = Math.abs(diff);
  const dir = diff < 0 ? "קר" : "חם";
  const label = a < T.vsYesterday.same ? "דומה לאתמול" : a <= T.vsYesterday.big ? `קצת ${dir} יותר מאתמול` : `הרבה יותר ${dir} מאתמול`;
  return { diffMax: round(diff * 10) / 10, label };
}

const isRainy = (h: Hour) => h.rain >= T.rainMm && h.rainProb >= T.rainProbForNext;

/** 10.6 – הגשם הבא, לפי התחזית השעתית בלבד, רק ב-12 השעות הקרובות */
export function rainNext(hours: Hour[], now: Date): { from: string; to: string; resolution: "hourly" } | null {
  const start = now.getTime() - 30 * 60_000;
  const horizon = now.getTime() + T.rainHorizonHours * 3600_000;
  const win = hours.filter((h) => { const t = Date.parse(h.at); return t >= start && t <= horizon; });
  const i = win.findIndex(isRainy);
  if (i < 0) return null;
  let j = i;
  while (j + 1 < win.length && isRainy(win[j + 1]!)) j++;
  const end = new Date(Date.parse(win[j]!.at) + 3600_000).toISOString();
  return { from: win[i]!.at, to: end, resolution: "hourly" };
}

/** חלוקת שעות היום לחלקי יום (5.4) */
export function dayParts(hours: Hour[], date: string) {
  return DAY_PARTS.map((p) => {
    const hs = hours.filter((h) => { const x = ilParts(new Date(h.at)); return x.date === date && x.hour >= p.from && x.hour < p.to; });
    if (hs.length === 0) return null;
    return {
      id: p.id, label: p.label,
      t: round(hs.reduce((s, h) => s + h.t, 0) / hs.length),
      feel: round(Math.min(...hs.map((h) => h.feel))),
      rainProb: Math.max(...hs.map((h) => h.rainProb)),
      code: hs[Math.floor(hs.length / 2)]!.code,
    };
  }).filter((x) => x !== null);
}

/** 10.1 – המשפט האנושי, מתבניות לפי סדר עדיפות */
export function daySentence(hours: Hour[], date: string, vs: { label: string; diffMax: number } | null): string {
  const parts = dayParts(hours, date);
  const todays = hours.filter((h) => ilParts(new Date(h.at)).date === date);
  const out: string[] = [];
  const rainParts = parts.filter((p) => p.rainProb >= T.rainProbForNext);
  if (rainParts.length > 0) {
    const where = rainParts.length >= 3 ? "במשך רוב היום" : rainParts.map((p) => (p.label === "בוקר" ? "בבוקר" : p.label === "ערב" ? "בערב" : p.label === "צהריים" ? "בצהריים" : "אחה\"צ")).join(" ו");
    const heavy = todays.some((h) => h.rain >= 2);
    out.push(`${heavy ? "גשם" : "גשם קל אפשרי"} ${where}.`);
  }
  if (vs && Math.abs(vs.diffMax) > T.vsYesterday.big) out.push(`${vs.label}.`);
  const m = parts.find((p) => p.id === "morning"), n = parts.find((p) => p.id === "noon");
  const word = (f: number) => (f < 8 ? "קר מאוד" : f < 14 ? "קר" : f < 19 ? "קריר" : f < 26 ? "נעים" : f < 31 ? "חם" : "חם מאוד");
  if (m && n && word(m.feel) !== word(n.feel)) out.unshift(`${word(m.feel)} בבוקר, ${word(n.feel)} בצהריים.`);
  else if (parts.length) out.unshift(`${word(Math.min(...parts.map((p) => p.feel)))} היום.`);
  if (todays.some((h) => h.wind >= 35)) out.push("רוח חזקה.");
  return out.join(" ");
}

export type Trend = { type: "warming" | "cooling" | "rain-coming"; date: string; from: number; to: number };

/** 10.7 – מגמות על 7 ימים */
export function trends(days: Day[]): Trend[] {
  const res: Trend[] = [];
  for (let i = 1; i < days.length; i++) {
    const base = days[0]!;
    if (i <= T.trendDays) {
      const d = days[i]!.max - base.max;
      if (d >= T.trendDelta && !res.some((r) => r.type === "warming")) res.push({ type: "warming", date: days[i]!.date, from: round(base.max), to: round(days[i]!.max) });
      if (d <= -T.trendDelta && !res.some((r) => r.type === "cooling")) res.push({ type: "cooling", date: days[i]!.date, from: round(base.max), to: round(days[i]!.max) });
    }
    const wet = (x: Day) => x.rainSum >= 1 && x.rainProb >= 50;
    if (i >= 2 && wet(days[i]!) && !wet(days[i - 1]!) && !wet(days[i - 2]!) && !res.some((r) => r.type === "rain-coming"))
      res.push({ type: "rain-coming", date: days[i]!.date, from: 0, to: round(days[i]!.rainSum) });
  }
  return res;
}

export type Window = { from: string; to: string; why: string };
type Activity = "walk" | "laundry" | "sit-outside";

/** 10.5 – חלונות פעילות: הרצף הארוך ביותר של שעות מתאימות + חלופי */
export function activityWindows(hours: Hour[], activity: Activity, date: string): Window[] {
  const day = hours.filter((h) => { const x = ilParts(new Date(h.at)); return x.date === date && x.hour >= 6 && x.hour <= 21; });
  const ok = (h: Hour) => {
    if (activity === "walk") return h.rainProb < T.walk.maxRainProb && h.feel >= T.walk.minFeel && h.feel <= T.walk.maxFeel && h.wind < T.walk.maxWind && h.code !== "dust";
    if (activity === "sit-outside") return h.rainProb < T.sitOutside.maxRainProb && h.feel >= T.sitOutside.minFeel && h.feel <= T.sitOutside.maxFeel && h.wind < T.sitOutside.maxWind;
    return h.rainProb < T.laundry.maxRainProb && h.rh < T.laundry.maxRh;
  };
  const runs: Hour[][] = [];
  let cur: Hour[] = [];
  for (const h of day) { if (ok(h)) cur.push(h); else { if (cur.length) runs.push(cur); cur = []; } }
  if (cur.length) runs.push(cur);
  const minLen = activity === "laundry" ? T.laundry.hours : 1;
  return runs
    .filter((r) => r.length >= minLen)
    .sort((a, b) => b.length - a.length)
    .slice(0, 2)
    .map((r) => {
      const end = new Date(Date.parse(r[r.length - 1]!.at) + 3600_000).toISOString();
      const feels = r.map((h) => h.feel);
      return { from: hhmm(r[0]!.at), to: hhmm(end), why: `יבש, מורגש ${round(Math.min(...feels))}°–${round(Math.max(...feels))}°` };
    });
}
