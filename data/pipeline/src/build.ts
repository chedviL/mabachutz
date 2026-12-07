/**
 * חישוב ופלט של ריצה – משותף לצינור האמיתי (run.ts) ולעולמות הבדיקה (worlds.ts).
 * כך העולמות עוברים בדיוק באותו קוד כמו הנתונים האמיתיים.
 */
import { cp, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  Cell, type Day, GRID_STEP, type Hour, ISRAEL_BBOX, Meta, type Observation, type Place, Scan, activityWindows, clothingFor,
  daySentence, ilParts, rainNext, trends, vsYesterday,
} from "@mabachutz/core";
import type { Raw } from "./open-meteo.js";

const r1 = (x: number) => Math.round(x * 10) / 10;
const round1 = (h: Hour): Hour => ({ ...h, t: r1(h.t), feel: r1(h.feel), rain: r1(h.rain), uv: r1(h.uv) });

export function buildDaily(hours: Hour[]): Day[] {
  const by = new Map<string, Hour[]>();
  for (const h of hours) { const d = ilParts(new Date(h.at)).date; (by.get(d) ?? by.set(d, []).get(d)!).push(h); }
  return [...by.entries()].filter(([, hs]) => hs.length >= 20).map(([date, hs]) => {
    const t = hs.map((h) => h.t), f = hs.map((h) => h.feel);
    const day = hs.filter((h) => { const x = ilParts(new Date(h.at)).hour; return x >= 8 && x <= 17; });
    const codes = (day.length ? day : hs).map((h) => h.code);
    const worst = ["thunder", "heavy-rain", "rain", "snow", "light-rain", "drizzle", "dust", "fog", "cloudy", "partly-cloudy", "clear"]
      .find((c) => codes.filter((x) => x === c).length >= (["cloudy", "partly-cloudy", "clear"].includes(c) ? codes.length / 3 : 1)) ?? "partly-cloudy";
    return {
      date, min: r1(Math.min(...t)), max: r1(Math.max(...t)), feelMin: r1(Math.min(...f)), feelMax: r1(Math.max(...f)),
      rainSum: r1(hs.reduce((a, h) => a + h.rain, 0)), rainProb: Math.max(...hs.map((h) => h.rainProb)),
      windMax: Math.round(Math.max(...hs.map((h) => h.wind))), uvMax: r1(Math.max(...hs.map((h) => h.uv))), code: worst as Day["code"],
    };
  });
}

/**
 * צירי הזמן של הריצה (spec 8.5): שעתי מ-24 שעות אחורה ועד 72 קדימה, ואחר כך כל 3 שעות עד 7 ימים.
 * אותו ציר לקובץ התא ולשכבות המפה – כך הכרטיס, היועץ והמפה רואים את אותן שעות.
 */
export function forecastTimes(now: Date): string[] {
  const t0 = Math.floor(now.getTime() / 3600_000) * 3600_000;
  const out: number[] = [];
  for (let h = -24; h <= 72; h++) out.push(t0 + h * 3600_000);
  // אחרי 72 שעות – רק שעות שמתחלקות ב-3 בשעון אוניברסלי (02:00, 05:00... בישראל), עד סוף היום השביעי
  for (let t = t0 + 73 * 3600_000; t <= t0 + 7 * 86400_000; t += 3600_000) if (new Date(t).getUTCHours() % 3 === 2) out.push(t);
  return out.map((t) => new Date(t).toISOString());
}

export function buildCell(r: Raw, now: Date): Cell {
  const today = ilParts(now).date;
  const yesterdayDate = ilParts(new Date(now.getTime() - 86400_000)).date;
  const days = buildDaily(r.hours);
  const yd = days.find((d) => d.date === yesterdayDate);
  const td = days.find((d) => d.date === today);
  const yesterday = yd ? { min: yd.min, max: yd.max, rainSum: yd.rainSum, feelMin: yd.feelMin, feelMax: yd.feelMax } : null;
  const vs = td && yesterday ? vsYesterday(td, yesterday) : null;
  const next12 = r.hours.filter((h) => Date.parse(h.at) >= now.getTime() - 3600_000).slice(0, 12);
  return Cell.parse({
    id: r.id, lat: r.lat, lon: r.lon, elev: r.elev,
    hourly: (() => { const keep = new Set(forecastTimes(now)); return r.hours.filter((h) => keep.has(h.at)).map(round1); })(),
    daily: days.filter((d) => d.date >= today),
    yesterday,
    derived: {
      sentence: daySentence(r.hours, today, vs),
      vsYesterday: vs,
      clothing: clothingFor(next12),
      rainNext: rainNext(r.hours, now),
      trends: trends(days.filter((d) => d.date >= today)),
      windows: { walk: activityWindows(r.hours, "walk", today), laundry: activityWindows(r.hours, "laundry", today) },
    },
  });
}

/** שכבות למפה (אבטיפוס: JSON משותף; בשלב 2 – טקסטורת "סרט") */
export function buildGrid(raw: Raw[], now: Date) {
  const times = forecastTimes(now);
  const pick = (r: Raw, f: (h: Hour) => number) => {
    const by = new Map(r.hours.map((h) => [h.at, h]));
    return times.map((t) => { const h = by.get(t); return h ? Math.round(f(h) * 10) / 10 : null; });
  };
  return {
    step: GRID_STEP, times, cells: raw.map((r) => r.id),
    t: raw.map((r) => pick(r, (h) => h.t)), rain: raw.map((r) => pick(r, (h) => h.rain)), cloud: raw.map((r) => pick(r, (h) => h.cloud)),
  };
}

/** scan.json – כל 3 שעות, מעכשיו ועד 72 שעות קדימה, ל-scan_country */
export function buildScan(raw: Raw[], now: Date, run: string): Scan {
  const t0 = Math.floor(now.getTime() / (3 * 3600_000)) * 3 * 3600_000;
  const times = Array.from({ length: 25 }, (_, i) => new Date(t0 + i * 3 * 3600_000).toISOString());
  const rows = (f: (h: Hour) => number) => raw.map((r) => {
    const by = new Map(r.hours.map((h) => [h.at, h]));
    return times.map((t) => { const h = by.get(t); return h ? Math.round(f(h) * 10) / 10 : 0; });
  });
  return Scan.parse({ run, times, cells: raw.map((r) => r.id), t: rows((h) => h.t), feel: rows((h) => h.feel), rainProb: rows((h) => h.rainProb), rain: rows((h) => h.rain), wind: rows((h) => h.wind) });
}

export type RunOutput = {
  cells: Cell[];
  /** התאים של הריצה הקודמת. undefined = להעביר את מה שיש בתיקייה (צינור אמיתי) */
  prev?: Cell[] | undefined;
  grid: ReturnType<typeof buildGrid>;
  scan: Scan;
  places: Place[];
  outline: string;
  meta: Meta;
  obs: Observation[] | null;
};

const exists = (p: string) => stat(p).then(() => true, () => false);

/** כתיבת ריצה. meta.json נכתב אחרון = מעבר אטומי */
export async function writeRun(out: string, o: RunOutput): Promise<void> {
  Meta.parse(o.meta);
  await mkdir(out, { recursive: true });
  await rm(join(out, "prev-cells"), { recursive: true, force: true });
  if (o.prev) {
    await mkdir(join(out, "prev-cells"), { recursive: true });
    for (const c of o.prev) await writeFile(join(out, "prev-cells", `${c.id}.json`), JSON.stringify(c));
  } else if (await exists(join(out, "cells"))) {
    await cp(join(out, "cells"), join(out, "prev-cells"), { recursive: true }); // ל"מה השתנה" (10.9)
  }
  await rm(join(out, "cells"), { recursive: true, force: true });
  await mkdir(join(out, "cells"), { recursive: true });
  for (const c of o.cells) await writeFile(join(out, "cells", `${c.id}.json`), JSON.stringify(c));
  if (o.obs) await writeFile(join(out, "obs.json"), JSON.stringify(o.obs));
  await writeFile(join(out, "grid.json"), JSON.stringify(o.grid));
  await writeFile(join(out, "scan.json"), JSON.stringify(o.scan));
  await writeFile(join(out, "places.json"), JSON.stringify(o.places));
  await writeFile(join(out, "outline.json"), o.outline);
  await writeFile(join(out, "meta.json"), JSON.stringify(o.meta));
}

export function gridMeta() {
  return { step: GRID_STEP, bbox: [...ISRAEL_BBOX] as [number, number, number, number] };
}
