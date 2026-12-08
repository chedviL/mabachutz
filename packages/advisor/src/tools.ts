/**
 * spec 9.7 – כלים דטרמיניסטיים מעל קבצי התא. ה-AI מבקש, השרת מחשב.
 * כל ערך שהכלים מחזירים נרשם ב-ledger לצורך בדיקת המספרים (9.8).
 */
import {
  type Cell, type Hour, type Place, THRESHOLDS, CLOTHING_LABEL, activityWindows, clothingFor, dayParts, feelExplain,
  hebDayName, hhmm, ilParts, nearestHourIndex, rainNext, trends,
} from "@mabachutz/core";
import type { Profile } from "@mabachutz/core";
import { searchPlaces } from "./places.js";

export type DataStore = {
  places: Place[];
  getCell(id: string): Promise<Cell | null>;
  meta: { run: string; sources: { id: string; updated: string; kind: "forecast" | "observation" | "estimate" }[] };
  now: Date;
};

export type ToolDef = { name: string; description: string; parameters: Record<string, unknown> };

const placeParam = { type: "string", description: "מזהה מקום (place id) מתוך find_place או מההקשר" };
const isoParam = (d: string) => ({ type: "string", description: `${d} – ISO 8601 עם אזור זמן` });

export const TOOL_DEFS: ToolDef[] = [
  { name: "find_place", description: "מחפש ישוב או שכונה בישראל לפי שם. מחזיר מזהים, או כמה אפשרויות אם השם כפול.",
    parameters: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
  { name: "get_now", description: "מזג האוויר בשעה הנוכחית (תחזית לשעה הזו) במקום.",
    parameters: { type: "object", properties: { place: placeParam }, required: ["place"] } },
  { name: "get_hourly", description: "נתונים שעתיים לטווח (עד 72 שעות קדימה): טמפרטורה, מורגשת, גשם, סיכוי גשם, רוח.",
    parameters: { type: "object", properties: { place: placeParam, from: isoParam("התחלה"), to: isoParam("סוף") }, required: ["place", "from", "to"] } },
  { name: "get_daily", description: "תחזית יומית לכמה ימים: מינימום, מקסימום, גשם, רוח, וחלקי יום.",
    parameters: { type: "object", properties: { place: placeParam, days: { type: "integer", minimum: 1, maximum: 7 } }, required: ["place"] } },
  { name: "get_clothing", description: "המלצת לבוש מחושבת לטווח שעות, לפי הפרופיל. השתמשו בה לכל שאלת לבוש/מטריה.",
    parameters: { type: "object", properties: { place: placeParam, from: isoParam("התחלה"), to: isoParam("סוף") }, required: ["place", "from", "to"] } },
  { name: "get_rain_next", description: "חלון הגשם הבא ב-12 השעות הקרובות (רזולוציה שעתית).",
    parameters: { type: "object", properties: { place: placeParam }, required: ["place"] } },
  { name: "get_activity_windows", description: "חלונות זמן טובים לפעילות ביום מסוים.",
    parameters: { type: "object", properties: { place: placeParam, activity: { type: "string", enum: ["walk", "laundry", "sit-outside"] }, date: { type: "string", description: "YYYY-MM-DD" } }, required: ["place", "activity", "date"] } },
  { name: "get_trend", description: "מגמות לשבוע הקרוב: התחממות, התקררות, גשם מתקרב.",
    parameters: { type: "object", properties: { place: placeParam }, required: ["place"] } },
  { name: "compare_places", description: "השוואה בין 2–3 מקומות בזמן נתון, עם מסקנה מחושבת.",
    parameters: { type: "object", properties: { places: { type: "array", items: placeParam, minItems: 2, maxItems: 3 }, at: isoParam("רגע ההשוואה") }, required: ["places", "at"] } },
];

export class Ledger {
  numbers: number[] = [];
  times = new Set<string>();
  add(v: unknown): void {
    if (typeof v === "number" && Number.isFinite(v)) { this.numbers.push(v, Math.round(v)); return; }
    if (typeof v === "string") {
      if (/^\d{4}-\d{2}-\d{2}T/.test(v)) { const x = ilParts(new Date(v)); this.times.add(`${x.hour}:${x.minute}`); this.numbers.push(x.hour, x.hour % 12 || 12); }
      else if (/^\d{1,2}:\d{2}$/.test(v)) { const [h, m] = v.split(":").map(Number) as [number, number]; this.times.add(`${h}:${m}`); this.numbers.push(h, h % 12 || 12); }
      for (const m of v.matchAll(/-?\d+(?:\.\d+)?/g)) this.numbers.push(Number(m[0]));
      return;
    }
    if (Array.isArray(v)) v.forEach((x) => this.add(x));
    else if (v && typeof v === "object") Object.values(v).forEach((x) => this.add(x));
  }
}

const r = Math.round;
const hourView = (h: Hour) => ({ time: h.at, hour: hhmm(h.at), temp: r(h.t), feels_like: r(h.feel), rain_mm: h.rain, rain_chance: h.rainProb, wind_kmh: h.wind, sky: h.code });

const ESTIMATE_TOOLS = new Set(["get_clothing", "get_rain_next", "get_activity_windows", "compare_places"]);

/** מקורות התשובה: רק אלה שהכלים שרצו השתמשו בהם. הכלים כאן קוראים תחזית בלבד – מדידה לא מוצגת. */
export function sourcesUsed(ran: Set<string>, all: DataStore["meta"]["sources"], now: Date): DataStore["meta"]["sources"] {
  const data = [...ran].filter((n) => n !== "find_place");
  if (!data.length) return [];
  const out = all.filter((s) => s.kind === "forecast");
  if (data.includes("get_observation")) out.push(...all.filter((s) => s.kind === "observation"));
  if (data.some((n) => ESTIMATE_TOOLS.has(n))) out.push({ id: "mabachutz", kind: "estimate", updated: now.toISOString() });
  return out;
}

export class Tools {
  ledger = new Ledger();
  usedPlaces = new Map<string, Place>();
  hourlyAsked: { cell: string; from: string; to: string } | null = null;
  /** כלים שרצו בהצלחה – לבניית המקורות (רק מה ששימש בפועל) */
  ran = new Set<string>();

  constructor(private store: DataStore, private profile: Profile) {}

  private async cellFor(placeId: string): Promise<{ place: Place; cell: Cell }> {
    const place = this.store.places.find((p) => p.id === placeId) ?? this.usedPlaces.get(placeId);
    if (!place) throw new Error(`מקום לא מוכר: ${placeId}. השתמשו ב-find_place.`);
    const cell = await this.store.getCell(place.cell);
    if (!cell) throw new Error(`אין נתונים למקום ${place.name}`);
    this.usedPlaces.set(place.id, place);
    return { place, cell };
  }

  private range(cell: Cell, from: string, to: string): Hour[] {
    const a = Date.parse(from), b = Date.parse(to);
    return cell.hourly.filter((h) => { const t = Date.parse(h.at); return t >= a - 30 * 60_000 && t <= b; });
  }

  /** מריץ כלי ומחזיר תוצאה (נרשמת ב-ledger) */
  async run(name: string, args: Record<string, any>): Promise<unknown> {
    let out: unknown;
    try { out = await this.exec(name, args); this.ran.add(name); } catch (e) { out = { error: (e as Error).message }; }
    this.ledger.add(out);
    return out;
  }

  private async exec(name: string, a: Record<string, any>): Promise<unknown> {
    const now = this.store.now;
    switch (name) {
      case "find_place": {
        const found = searchPlaces(String(a.name ?? ""), this.store.places, 4);
        if (found.length === 0) return { found: false };
        for (const p of found) this.usedPlaces.set(p.id, p);
        const exact = found.filter((p) => p.name === a.name || p.alt.includes(a.name));
        const list = exact.length ? exact : found;
        return { found: true, ambiguous: list.length > 1, places: list.map((p) => ({ id: p.id, name: p.name, kind: p.kind })) };
      }
      case "get_now": {
        const { place, cell } = await this.cellFor(a.place);
        const h = cell.hourly[nearestHourIndex(cell.hourly, now)]!;
        return { place: place.name, ...hourView(h), humidity: h.rh, feels_note: feelExplain(h), kind: "forecast" };
      }
      case "get_hourly": {
        const { place, cell } = await this.cellFor(a.place);
        const hs = this.range(cell, a.from, a.to);
        this.hourlyAsked = { cell: cell.id, from: a.from, to: a.to };
        const step = hs.length > 18 ? 3 : 1;
        return { place: place.name, hours: hs.filter((_, i) => i % step === 0).map(hourView) };
      }
      case "get_daily": {
        const { place, cell } = await this.cellFor(a.place);
        const today = ilParts(now).date;
        const days = cell.daily.slice(0, Math.min(7, Number(a.days ?? 3)));
        return {
          place: place.name,
          days: days.map((d) => ({
            day: hebDayName(d.date, today), date: d.date, min: r(d.min), max: r(d.max), feels_min: r(d.feelMin), feels_max: r(d.feelMax),
            rain_mm: d.rainSum, rain_chance: d.rainProb, wind_max: d.windMax, sky: d.code,
            parts: dayParts(cell.hourly, d.date).map((p) => ({ part: p.label, temp: p.t, feels: p.feel, rain_chance: p.rainProb })),
          })),
          vs_yesterday: cell.derived.vsYesterday,
        };
      }
      case "get_clothing": {
        const { place, cell } = await this.cellFor(a.place);
        const hs = this.range(cell, a.from, a.to ?? new Date(Date.parse(a.from) + 3600_000).toISOString());
        const c = clothingFor(hs, this.profile);
        return {
          place: place.name, level: CLOTHING_LABEL[c.level],
          extras: c.items.map((i) => ({ umbrella: "מטריה", "sun-hat": "כובע שמש", layers: "שכבה שאפשר להוריד", "kids-layers": "שכבות לילדים" })[i]),
          reason: c.reason, feels_min: hs.length ? r(Math.min(...hs.map((h) => h.feel))) : null, feels_max: hs.length ? r(Math.max(...hs.map((h) => h.feel))) : null,
          kind: "estimate",
        };
      }
      case "get_rain_next": {
        const { place, cell } = await this.cellFor(a.place);
        const rn = rainNext(cell.hourly, now);
        return rn ? { place: place.name, rain: true, from: hhmm(rn.from), to: hhmm(rn.to), from_iso: rn.from, resolution: "hourly – לא מדויק לדקות" } : { place: place.name, rain: false, hours_checked: THRESHOLDS.rainHorizonHours };
      }
      case "get_activity_windows": {
        const { place, cell } = await this.cellFor(a.place);
        return { place: place.name, activity: a.activity, date: a.date, windows: activityWindows(cell.hourly, a.activity, a.date), kind: "estimate" };
      }
      case "get_trend": {
        const { place, cell } = await this.cellFor(a.place);
        const today = ilParts(now).date;
        return { place: place.name, trends: trends(cell.daily).map((t) => ({ ...t, day: hebDayName(t.date, today) })) };
      }
      case "compare_places": {
        const rows: (ReturnType<typeof hourView> & { place: string; id: string })[] = [];
        for (const id of (a.places as string[]).slice(0, 3)) {
          const { place, cell } = await this.cellFor(id);
          const h = cell.hourly[nearestHourIndex(cell.hourly, new Date(a.at))]!;
          rows.push({ place: place.name, id: place.id, ...hourView(h) });
        }
        const pleasant = (x: (typeof rows)[number]) => -Math.abs(x.feels_like - 22) - x.rain_chance / 10 - x.wind_kmh / 10;
        const best = [...rows].sort((x, y) => pleasant(y) - pleasant(x))[0];
        const warmest = [...rows].sort((x, y) => y.temp - x.temp)[0];
        return { rows, more_pleasant: best?.place, warmest: warmest?.place, kind: "estimate" };
      }
    }
    throw new Error(`כלי לא מוכר: ${name}`);
  }
}
