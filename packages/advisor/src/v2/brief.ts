/**
 * תמונת המצב (advisor-design 5.1, 17.4) – דטרמיניסטית, בלי AI.
 * שלוש שכבות: ערכים · יחסים מחושבים · "מה בולט". עשירה אבל קומפקטית: היום, מחר, 12 השעות הקרובות
 * וטווח הנושא. כל השאר – דרך כלים, לפי השאלה.
 */
import {
  type Cell, type Hour, type Place, type Profile, type Series, CLOTHING_LABEL, THRESHOLDS as T,
  activityWindows, addDays, clothingFor, dayParts, dirWord, distanceKm, feelExplain, hhmm, hoursIn, ilParts, ilToDate,
  inWords, nearestHourIndex, peakLow, rainNext, rhWord, trends, windTrend, windWord,
} from "@mabachutz/core";
import { FactBook } from "./book.js";
import type { StoreV2 } from "./store.js";

export const SKY_HE: Record<string, string> = {
  clear: "בהיר", "partly-cloudy": "מעונן חלקית", cloudy: "מעונן", fog: "ערפל", drizzle: "טפטוף", "light-rain": "גשם קל",
  rain: "גשם", "heavy-rain": "גשם חזק", thunder: "סופות רעמים", snow: "שלג", dust: "אובך",
};

const r = Math.round;
const r1 = (x: number) => Math.round(x * 10) / 10;

export type Window = { from: string; to: string };
export type BriefInput = { place: Place; window?: Window | null | undefined; profile?: Profile | undefined };
export type Brief = { book: FactBook; text: string; ids: string[]; highlights: string[]; cell: Cell | null };

/** ההקשר המשותף לכל הכלים: עדכון התחזית, מקום כ-{id,name} */
export function forecastUpdated(store: StoreV2): string {
  return store.meta.sources.find((s) => s.kind === "forecast")?.updated ?? store.meta.run;
}

export function confidenceFor(now: Date, from: string): "high" | "medium" | "low" {
  const lead = (Date.parse(from) - now.getTime()) / 3600_000;
  return lead <= 24 ? "high" : lead <= 72 ? "medium" : "low";
}

/** עובדות לשעה אחת (עכשיו / רגע בהשוואה) */
export function hourFacts(book: FactBook, p: Place, h: Hour, updated: string, note = ""): string[] {
  const base = { place: p.id, placeName: p.name, at: h.at, kind: "forecast" as const, source: "open-meteo", updated };
  const ex = feelExplain(h);
  const ids = [
    book.fact({ ...base, metric: "temp", value: r(h.t), unit: "°", note: `טמפ'${note}` }).id,
    book.fact({ ...base, metric: "feel", value: r(h.feel), unit: "°", note: `מורגש${note}`, ...(ex ? { label: ex } : {}) }).id,
    book.fact({ ...base, metric: "sky", value: SKY_HE[h.code] ?? h.code, unit: "" }).id,
    book.fact({ ...base, metric: "rain_prob", value: h.rainProb, unit: "%" }).id,
    book.fact({ ...base, metric: "wind", value: h.wind, unit: "קמ\"ש", label: `${windWord(h.wind)}, ${dirWord(h.windDir)}` }).id,
    book.fact({ ...base, metric: "rh", value: r(h.rh), unit: "%", ...(rhWord(h.rh) ? { label: rhWord(h.rh)! } : {}) }).id,
  ];
  if (h.rain >= 0.1) ids.push(book.fact({ ...base, metric: "rain_mm", value: r1(h.rain), unit: "mm" }).id);
  return ids;
}

/** סדרה מצומצמת: עד ~8 נקודות */
export function series(book: FactBook, p: Place, hs: Hour[], key: "t" | "feel" | "rainProb" | "wind", updated: string): Series | null {
  if (!hs.length) return null;
  const step = Math.max(1, Math.ceil(hs.length / 8));
  const metric = key === "t" ? "temp" : key === "feel" ? "feel" : key === "rainProb" ? "rain_prob" : "wind";
  const unit = key === "rainProb" ? "%" : key === "wind" ? "קמ\"ש" : "°";
  return book.addSeries({ metric, unit, place: p.id, placeName: p.name, kind: "forecast", source: "open-meteo", updated, points: hs.filter((_, i) => i % step === 0).map((h) => ({ at: h.at, v: r(h[key]) })) });
}

/** עובדות לטווח: הקר/החם ביותר, סיכוי הגשם המרבי, כמות, רוח מרבית */
export function rangeFacts(book: FactBook, p: Place, hs: Hour[], w: Window, updated: string): string[] {
  if (!hs.length) return [];
  const base = { place: p.id, placeName: p.name, kind: "forecast" as const, source: "open-meteo", updated };
  const f = peakLow(hs, "feel")!, rp = peakLow(hs, "rainProb")!, wd = peakLow(hs, "wind")!;
  const mm = r1(hs.reduce((s, h) => s + h.rain, 0));
  return [
    book.fact({ ...base, metric: "feel", value: r(f.min.feel), unit: "°", at: f.min.at, note: "מורגש – הנמוך בטווח" }).id,
    book.fact({ ...base, metric: "feel", value: r(f.max.feel), unit: "°", at: f.max.at, note: "מורגש – הגבוה בטווח" }).id,
    book.fact({ ...base, metric: "rain_prob", value: rp.max.rainProb, unit: "%", at: rp.max.at, note: "סיכוי גשם – המרבי בטווח" }).id,
    book.fact({ ...base, metric: "rain_mm", value: mm, unit: "mm", from: w.from, to: w.to, note: "גשם מצטבר בטווח" }).id,
    book.fact({ ...base, metric: "wind", value: wd.max.wind, unit: "קמ\"ש", at: wd.max.at, note: "רוח – המרבית בטווח", label: windWord(wd.max.wind) }).id,
  ];
}

/** עובדות ליום: מינ', מקס', מורגש, גשם, רוח, מצב + סדרות חלקי יום */
export function dayFacts(book: FactBook, p: Place, cell: Cell, date: string, updated: string): string[] {
  const d = cell.daily.find((x) => x.date === date);
  if (!d) return [];
  const from = ilToDate(date, 0).toISOString(), to = ilToDate(date, 23, 59).toISOString();
  const base = { place: p.id, placeName: p.name, from, to, kind: "forecast" as const, source: "open-meteo", updated };
  const ids = [
    book.fact({ ...base, metric: "min", value: r(d.min), unit: "°", note: "טמפ' מינ'" }).id,
    book.fact({ ...base, metric: "max", value: r(d.max), unit: "°", note: "טמפ' מקס'" }).id,
    book.fact({ ...base, metric: "feel", value: r(d.feelMin), unit: "°", note: "מורגש מינ'" }).id,
    book.fact({ ...base, metric: "feel", value: r(d.feelMax), unit: "°", note: "מורגש מקס'" }).id,
    book.fact({ ...base, metric: "rain_prob", value: d.rainProb, unit: "%", note: "סיכוי גשם מרבי" }).id,
    book.fact({ ...base, metric: "wind", value: d.windMax, unit: "קמ\"ש", note: "רוח מרבית", label: windWord(d.windMax) }).id,
    book.fact({ ...base, metric: "sky", value: SKY_HE[d.code] ?? d.code, unit: "" }).id,
  ];
  if (d.rainSum >= 0.1) ids.push(book.fact({ ...base, metric: "rain_mm", value: r1(d.rainSum), unit: "mm", note: "גשם ביום" }).id);
  const parts = dayParts(cell.hourly, date);
  if (parts.length) {
    const at = (pid: string) => ilToDate(date, ({ morning: 7, noon: 12, afternoon: 15, evening: 19 } as Record<string, number>)[pid] ?? 12).toISOString();
    ids.push(book.addSeries({ metric: "feel", unit: "°", place: p.id, placeName: p.name, kind: "forecast", source: "open-meteo", updated, points: parts.map((x) => ({ at: at(x.id), v: x.feel })) }).id);
    if (parts.some((x) => x.rainProb >= 20)) ids.push(book.addSeries({ metric: "rain_prob", unit: "%", place: p.id, placeName: p.name, kind: "forecast", source: "open-meteo", updated, points: parts.map((x) => ({ at: at(x.id), v: x.rainProb })) }).id);
  }
  return ids;
}

/** החלטות לבוש ומטריה לטווח */
export function clothingDecisions(book: FactBook, p: Place, hs: Hour[], w: Window, profile: Profile, updated: string): string[] {
  if (!hs.length) return [];
  const c = clothingFor(hs, profile);
  const rf = rangeFacts(book, p, hs, w, updated);
  const conf = confidenceFor(book.now, w.from);
  const ids = [book.decision({
    type: "clothing", value: c.level, text: `${CLOTHING_LABEL[c.level]}${c.items.includes("layers") ? " + שכבה שאפשר להוריד" : ""}${c.items.includes("kids-layers") ? " + שכבה נוספת לילדים" : ""}`,
    because: [rf[0]!, rf[1]!], place: p.id, placeName: p.name, from: w.from, to: w.to, confidence: conf,
  }).id];
  const maxProb = Math.max(...hs.map((h) => h.rainProb));
  ids.push(book.decision({
    type: "umbrella", value: maxProb >= T.umbrellaProb ? "yes" : "no", text: maxProb >= T.umbrellaProb ? "כדאי מטריה" : "אין צורך במטריה",
    because: [rf[2]!], place: p.id, placeName: p.name, from: w.from, to: w.to,
    confidence: maxProb >= 70 || maxProb < 15 ? conf : conf === "high" ? "medium" : "low",
  }).id);
  if (c.items.includes("sun-hat")) ids.push(book.decision({ type: "comfort", value: "sun-hat", text: "כובע שמש", because: [], place: p.id, placeName: p.name, from: w.from, to: w.to, confidence: conf }).id);
  return [...rf, ...ids];
}

/** הגשם הבא – עם תוויות זמן במילים */
export function rainNextDecision(book: FactBook, p: Place, cell: Cell, updated: string): string[] {
  const now = book.now;
  const rn = rainNext(cell.hourly, now);
  const base = { place: p.id, placeName: p.name, kind: "forecast" as const, source: "open-meteo", updated };
  if (!rn) return [book.decision({ type: "rain_next", value: "dry", text: `לא צפוי גשם ב-${T.rainHorizonHours} השעות הקרובות`, because: [], place: p.id, placeName: p.name, confidence: "medium" }).id];
  const nowRain = Date.parse(rn.from) <= now.getTime() + 30 * 60_000;
  const a = book.fact({ ...base, metric: "time", value: hhmm(rn.from), unit: "", at: rn.from, note: nowRain ? "הגשם – התחיל" : "הגשם – התחלה", label: nowRain ? "עכשיו" : inWords(now.getTime(), Date.parse(rn.from)) });
  const b = book.fact({ ...base, metric: "time", value: hhmm(rn.to), unit: "", at: rn.to, note: "הגשם – סיום משוער", label: inWords(now.getTime(), Date.parse(rn.to)) });
  return [a.id, b.id, book.decision({ type: "rain_next", value: nowRain ? "raining" : "coming", text: nowRain ? "יורד עכשיו" : "גשם בקרוב", because: [a.id, b.id], place: p.id, placeName: p.name, from: rn.from, to: rn.to, confidence: "medium" }).id];
}

export function trendDecisions(book: FactBook, p: Place, cell: Cell, updated: string): string[] {
  const ids: string[] = [];
  const today = ilParts(book.now).date;
  for (const t of trends(cell.daily.filter((d) => d.date >= today))) {
    const base = { place: p.id, placeName: p.name, kind: "forecast" as const, source: "open-meteo", updated, from: ilToDate(t.date, 0).toISOString(), to: ilToDate(t.date, 23, 59).toISOString() };
    if (t.type === "rain-coming") {
      const f = book.fact({ ...base, metric: "rain_mm", value: t.to, unit: "mm", note: "גשם ביום הגשום הבא" });
      ids.push(f.id, book.decision({ type: "trend", value: "rain-coming", text: "גשם חוזר", because: [f.id], place: p.id, placeName: p.name, from: base.from, to: base.to, confidence: confidenceFor(book.now, base.from) }).id);
    } else {
      const a = book.fact({ ...base, from: ilToDate(today, 0).toISOString(), to: ilToDate(today, 23, 59).toISOString(), metric: "max", value: t.from, unit: "°", note: "טמפ' מקס'" });
      const b = book.fact({ ...base, metric: "max", value: t.to, unit: "°", note: "טמפ' מקס'" });
      ids.push(a.id, b.id, book.decision({ type: "trend", value: t.type, text: t.type === "warming" ? "התחממות" : "התקררות", because: [a.id, b.id], place: p.id, placeName: p.name, from: base.from, to: base.to, confidence: confidenceFor(book.now, base.from) }).id);
    }
  }
  return ids;
}

/** מדידה מהתחנה הקרובה (עד 5 ק"מ, עד 70 דק') + הפרש מהתחזית */
export async function obsFacts(book: FactBook, store: StoreV2, p: Place, nowHour: Hour | undefined, maxKm = 5): Promise<{ ids: string[]; diff: string | null }> {
  const all = (await store.obs?.()) ?? [];
  const now = book.now.getTime();
  const near = all
    .filter((o) => o.t != null && now - Date.parse(o.at) <= 70 * 60_000 && Date.parse(o.at) <= now + 5 * 60_000)
    .map((o) => ({ o, d: distanceKm(o, p) }))
    .filter((x) => x.d <= maxKm)
    .sort((a, b) => a.d - b.d)[0];
  if (!near) return { ids: [], diff: null };
  const { o, d } = near;
  const base = { place: p.id, placeName: p.name, at: o.at, kind: "observation" as const, source: "ims", updated: o.at };
  const st = `תחנת ${o.name}, ${r1(d)} ק"מ`;
  const ids = [book.fact({ ...base, metric: "temp", value: r1(o.t!), unit: "°", note: `טמפ' נמדדת (${st})` }).id];
  if (o.rh != null) ids.push(book.fact({ ...base, metric: "rh", value: r(o.rh), unit: "%", note: "לחות נמדדת" }).id);
  if (o.wind != null) ids.push(book.fact({ ...base, metric: "wind", value: o.wind, unit: "קמ\"ש", note: "רוח נמדדת", ...(o.windDir != null ? { label: dirWord(o.windDir) } : {}) }).id);
  let diff: string | null = null;
  if (nowHour && Math.abs(o.t! - nowHour.t) >= 0.5) {
    const x = book.fact({ place: p.id, placeName: p.name, at: o.at, kind: "estimate", source: "mabachutz", updated: o.at, metric: "delta", value: r1(o.t! - nowHour.t), unit: "°", note: "המדידה פחות התחזית לשעה הזו" });
    ids.push(x.id);
    if (Math.abs(o.t! - nowHour.t) >= 1.5) diff = x.id;
  }
  return { ids, diff };
}

/** תמונת המצב המלאה */
export async function buildBrief(store: StoreV2, input: BriefInput, book = new FactBook(store.now)): Promise<Brief> {
  const { place: p } = input;
  const cell = await store.getCell(p.cell);
  if (!cell) return { book, text: `אין נתונים ל${p.name}.`, ids: [], highlights: [], cell: null };
  const now = store.now, updated = forecastUpdated(store);
  const today = ilParts(now).date, tomorrow = addDays(today, 1);
  const h0 = cell.hourly[nearestHourIndex(cell.hourly, now)];
  const sections: [string, string[]][] = [];
  const hl: { text: string; prio: number }[] = [];

  // ---- ערכים ----
  const nowIds = h0 ? hourFacts(book, p, h0, updated) : [];
  sections.push([`עכשיו (תחזית לשעה ${h0 ? hhmm(h0.at) : "?"})`, nowIds]);
  const ob = await obsFacts(book, store, p, h0);
  if (ob.ids.length) sections.push(["מדידה בפועל", ob.ids]);

  const next12 = cell.hourly.filter((h) => { const t = Date.parse(h.at); return t >= now.getTime() - 30 * 60_000 && t <= now.getTime() + 12 * 3600_000; });
  sections.push(["12 השעות הקרובות", (["t", "feel", "rainProb", "wind"] as const).map((k) => series(book, p, next12, k, updated)?.id).filter((x): x is string => !!x)]);
  sections.push(["היום", dayFacts(book, p, cell, today, updated)]);
  sections.push(["מחר", dayFacts(book, p, cell, tomorrow, updated)]);

  const w = input.window ?? { from: now.toISOString(), to: new Date(now.getTime() + 4 * 3600_000).toISOString() };
  const whs = hoursIn(cell.hourly, w.from, w.to);
  if (input.window) {
    const ids = rangeFacts(book, p, whs, w, updated);
    if (whs.length > 1 && whs.length <= 24) ids.push(...(["feel", "rainProb"] as const).map((k) => series(book, p, whs, k, updated)?.id).filter((x): x is string => !!x));
    sections.push([`טווח הנושא: ${book.when(w.from)}–${hhmm(w.to)}`, ids]);
  }

  // ---- החלטות ----
  const dec = [...clothingDecisions(book, p, whs, w, input.profile ?? {}, updated), ...rainNextDecision(book, p, cell, updated), ...trendDecisions(book, p, cell, updated)];
  if (ilParts(now).hour < 19) {
    const ws = activityWindows(cell.hourly, "walk", today);
    if (ws[0]) dec.push(book.decision({ type: "window", value: "walk", text: `חלון טוב להליכה היום ${ws[0].from}–${ws[0].to}`, because: [], place: p.id, placeName: p.name, confidence: "high" }).id);
  }
  sections.push([`החלטות מחושבות (לטווח ${book.when(w.from)}–${hhmm(w.to)}, אלא אם צוין)`, dec]);

  // ---- יחסים ----
  const rel: string[] = [];
  const vs = cell.derived.vsYesterday;
  if (vs) {
    const f = book.fact({ place: p.id, placeName: p.name, kind: "estimate", source: "mabachutz", updated, from: ilToDate(today, 0).toISOString(), to: ilToDate(today, 23, 59).toISOString(), metric: "delta", value: vs.diffMax, unit: "°", note: "מקס' היום פחות מקס' אתמול", label: vs.label });
    rel.push(f.id);
    if (Math.abs(vs.diffMax) >= 3) hl.push({ text: `${vs.label} [${f.id}]`, prio: 2 });
  }
  const todayLeft = cell.hourly.filter((h) => ilParts(new Date(h.at)).date === today && Date.parse(h.at) >= now.getTime() - 30 * 60_000);
  const pl = peakLow(todayLeft, "feel");
  if (pl && todayLeft.length >= 3) {
    const a = book.fact({ place: p.id, placeName: p.name, kind: "forecast", source: "open-meteo", updated, metric: "time", value: hhmm(pl.max.at), unit: "", at: pl.max.at, note: "השעה הנעימה/החמה ביותר בהמשך היום" });
    rel.push(a.id);
    if (pl.max.feel - pl.min.feel >= 8) hl.push({ text: `פער גדול בין שעות קרות לחמות היום [${a.id}]`, prio: 5 });
  }
  if (rel.length) sections.push(["יחסים מחושבים", rel]);

  // ---- מה בולט ----
  const rn = rainNext(cell.hourly, now);
  if (rn) {
    const ids = dec.filter((id) => id.startsWith("f") && book.facts.get(id)?.note?.startsWith("הגשם"));
    hl.push({ text: Date.parse(rn.from) <= now.getTime() + 30 * 60_000 ? `יורד גשם עכשיו; סיום משוער [${ids[1] ?? ""}]` : `גשם בשעות הקרובות [${ids[0] ?? ""}]`, prio: 1 });
  }
  if (h0 && feelExplain(h0)) hl.push({ text: `${feelExplain(h0)} [${nowIds[1]}]`, prio: 3 });
  const wt = windTrend(next12);
  if (wt) hl.push({ text: `הרוח ${wt} בשעות הקרובות [${book.series.size ? [...book.series.values()].find((s) => s.metric === "wind")?.id ?? "" : ""}]`, prio: 3 });
  else if (h0 && h0.wind >= 30) hl.push({ text: `רוח ${windWord(h0.wind)} עכשיו [${nowIds[4]}]`, prio: 3 });
  if (ob.diff) hl.push({ text: `המדידה בפועל שונה מהתחזית [${ob.diff}]`, prio: 4 });
  const tr = trends(cell.daily.filter((d) => d.date >= today))[0];
  const trD = [...book.decisions.values()].find((d) => d.type === "trend");
  if (tr) hl.push({ text: `${tr.type === "warming" ? "התחממות" : tr.type === "cooling" ? "התקררות" : "גשם חוזר"} ב${book.when(ilToDate(tr.date, 12).toISOString(), false)}${trD ? ` [${trD.id}]` : ""}`, prio: 6 });
  if (h0 && (h0.rh < 30 || h0.code === "dust")) hl.push({ text: h0.code === "dust" ? `אובך עכשיו [${nowIds[2]}]` : `אוויר יבש מאוד [${nowIds[5]}]`, prio: 2 });
  const highlights = hl.sort((a, b) => a.prio - b.prio).slice(0, 6).map((x) => x.text);

  const head = `מקום: ${p.name} (id=${p.id}) · גובה התא ${cell.elev} מ' · התחזית עודכנה ${book.when(updated)}`;
  const seen = new Set<string>();
  const text = [head, ...sections.filter(([, ids]) => ids.length).map(([t, ids]) => `## ${t}\n${book.lines(ids, seen)}`), highlights.length ? `## מה בולט\n${highlights.map((h) => `- ${h}`).join("\n")}` : ""].filter(Boolean).join("\n\n");
  return { book, text, ids: book.idsSince(0), highlights, cell };
}
