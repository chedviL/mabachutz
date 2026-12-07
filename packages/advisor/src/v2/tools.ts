/**
 * כלים v2 (advisor-design 5.2): מעט כלים גמישים. כל כלי מוסיף עובדות ל-FactBook ומחזיר למודל
 * את השורות החדשות בלבד. המודל מבקש לפי השאלה – תמונת המצב לא מכילה הכל.
 */
import {
  type Cell, type Hour, type Place, type Profile, ACTIVITY_PROFILES, GENERAL_PROFILE, type ActivityProfile,
  addDays, cellCenter, distanceKm, goodRuns, hhmm, hoursIn, ilParts, ilToDate, judgeHours, mainObstacle,
  nearestHourIndex, rainEpisodes, windWord,
} from "@mabachutz/core";
import { hasWord, norm } from "../hebrew.js";
import { searchPlaces } from "../places.js";
import type { ToolDef } from "../tools.js";
import type { FactBook } from "./book.js";
import {
  type Window, clothingDecisions, confidenceFor, dayFacts, forecastUpdated, hourFacts, obsFacts, rangeFacts, series,
  trendDecisions,
} from "./brief.js";
import type { StoreV2 } from "./store.js";

const place = { type: "string", description: "מזהה מקום (id) מתמונת המצב או מ-find_place" };
const iso = (d: string) => ({ type: "string", description: `${d} – ISO 8601 עם אזור זמן` });

export const TOOL_DEFS_V2: ToolDef[] = [
  { name: "find_place", description: "חיפוש ישוב או שכונה לפי שם. מחזיר מזהים, או כמה אפשרויות אם השם כפול.",
    parameters: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
  { name: "weather", description: "נתונים לטווח זמן במקום: עד 36 שעות – שעתי (טמפ', מורגש, סיכוי גשם, רוח) + קיצון בטווח; טווח ארוך – יומי עד 7 ימים.",
    parameters: { type: "object", properties: { place, from: iso("התחלה"), to: iso("סוף") }, required: ["place", "from", "to"] } },
  { name: "advice", description: "החלטות מחושבות לטווח: clothing (לבוש+מטריה, לפי הפרופיל), activity (התאמה לפעילות כלשהי – גם לא מוגדרת: כתבו אותה במילים), go_or_wait (לצאת עכשיו או לחכות). מחזיר החלטה, חלונות מתאימים וגורמים.",
    parameters: { type: "object", properties: { place, from: iso("התחלה"), to: iso("סוף"), kind: { type: "string", enum: ["clothing", "activity", "go_or_wait"] }, activity: { type: "string", description: "הפעילות במילים, למשל 'אירוע בחצר', 'כביסה', 'אופניים'" }, kids: { type: "boolean" } }, required: ["place", "from", "to", "kind"] } },
  { name: "compare", description: "השוואה: בין 2–3 מקומות באותו טווח, או באותו מקום בין 2–3 טווחי זמן (למשל היום מול מחר). מחזיר ערכים ומסקנה מחושבת.",
    parameters: { type: "object", properties: {
      places: { type: "array", items: place, minItems: 1, maxItems: 3 },
      windows: { type: "array", items: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } }, required: ["from", "to"] }, minItems: 1, maxItems: 3 },
    }, required: ["places", "windows"] } },
  { name: "trend", description: "מגמות לשבוע: התחממות, התקררות, ימים גשומים ויבשים, יומי לכל יום.",
    parameters: { type: "object", properties: { place }, required: ["place"] } },
  { name: "scan_country", description: "חיפוש בכל הארץ בטווח זמן: want = pleasant / hot / cold / rain / dry / wind. מחזיר אזורים מדורגים.",
    parameters: { type: "object", properties: { from: iso("התחלה"), to: iso("סוף"), want: { type: "string", enum: ["pleasant", "hot", "cold", "rain", "dry", "wind"] } }, required: ["from", "to", "want"] } },
  { name: "shabbat", description: "זמני כניסה ויציאה של השבת או החג הקרובים ותחזית לחלקי השבת.",
    parameters: { type: "object", properties: { place }, required: ["place"] } },
  { name: "changes", description: "מה השתנה בתחזית מאז העדכון הקודם (ימים הקרובים): מקסימום, גשם.",
    parameters: { type: "object", properties: { place }, required: ["place"] } },
  { name: "observations", description: "מדידות בפועל מתחנות קרובות (עד 15 ק\"מ).",
    parameters: { type: "object", properties: { place }, required: ["place"] } },
];

type A = Record<string, unknown>;
const r = Math.round;

export class ToolsV2 {
  /** שמות הכלים שרצו – למדדים */
  readonly ran: string[] = [];
  constructor(private store: StoreV2, private book: FactBook, private profile: Profile, private extraPlaces = new Map<string, Place>()) {}

  private placeOf(id: unknown): Place {
    const p = this.store.places.find((x) => x.id === id) ?? this.extraPlaces.get(String(id));
    if (!p) throw new Error(`מקום לא מוכר: ${String(id)}. השתמשו ב-find_place.`);
    return p;
  }
  private async cellOf(p: Place): Promise<Cell> {
    const c = await this.store.getCell(p.cell);
    if (!c) throw new Error(`אין נתונים ל${p.name}`);
    return c;
  }
  private win(a: A): Window {
    const from = String(a.from ?? this.store.now.toISOString());
    const to = String(a.to ?? new Date(Date.parse(from) + 3 * 3600_000).toISOString());
    if (!Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(to))) throw new Error("זמן לא תקין – ISO 8601");
    return Date.parse(to) > Date.parse(from) ? { from, to } : { from, to: new Date(Date.parse(from) + 3600_000).toISOString() };
  }
  private get updated() { return forecastUpdated(this.store); }

  /** מריץ כלי. מחזיר למודל את השורות החדשות (או שגיאה) */
  async run(name: string, a: A): Promise<{ lines: string } | { error: string }> {
    this.ran.push(name);
    const mark = this.book.mark();
    try {
      const extra = await this.exec(name, a);
      const lines = this.book.lines(this.book.idsSince(mark));
      return { lines: [lines, extra].filter(Boolean).join("\n") || "אין נתונים נוספים." };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }

  private async exec(name: string, a: A): Promise<string | void> {
    const now = this.store.now, upd = this.updated;
    switch (name) {
      case "find_place": {
        const found = searchPlaces(String(a.name ?? ""), this.store.places, 4);
        if (!found.length) return "לא נמצא ישוב בשם הזה.";
        for (const p of found) this.extraPlaces.set(p.id, p);
        return found.map((p) => `${p.id} = ${p.name} (${p.kind})`).join("\n");
      }
      case "weather": {
        const p = this.placeOf(a.place), cell = await this.cellOf(p), w = this.win(a);
        const hours = (Date.parse(w.to) - Date.parse(w.from)) / 3600_000;
        const hs = hoursIn(cell.hourly, w.from, w.to);
        if (hours <= 36 && hs.length) {
          rangeFacts(this.book, p, hs, w, upd);
          for (const k of ["t", "feel", "rainProb", "wind"] as const) series(this.book, p, hs, k, upd);
          const eps = rainEpisodes(hs);
          for (const e of eps) this.book.fact({ place: p.id, placeName: p.name, kind: "forecast", source: "open-meteo", updated: upd, metric: "rain_mm", value: e.mm, unit: "mm", from: e.from, to: e.to, note: "אפיזודת גשם" });
          if (Math.abs(Date.parse(w.from) - now.getTime()) < 45 * 60_000) await obsFacts(this.book, this.store, p, cell.hourly[nearestHourIndex(cell.hourly, now)]);
        } else {
          const d0 = ilParts(new Date(w.from)).date, d1 = ilParts(new Date(w.to)).date;
          for (const d of cell.daily) if (d.date >= d0 && d.date <= d1) dayFacts(this.book, p, cell, d.date, upd);
          if (!cell.daily.some((d) => d.date >= d0 && d.date <= d1)) return "הטווח מחוץ לתחזית הזמינה (עד 7 ימים).";
        }
        return;
      }
      case "advice": {
        const p = this.placeOf(a.place), cell = await this.cellOf(p), w = this.win(a);
        const hs = hoursIn(cell.hourly, w.from, w.to);
        if (!hs.length) return "אין נתונים שעתיים לטווח הזה (שעתי עד 72 שעות קדימה).";
        const kind = String(a.kind);
        if (kind === "clothing") { clothingDecisions(this.book, p, hs, w, { ...this.profile, ...(a.kids ? { kids: true } : {}) }, upd); return; }
        if (kind === "go_or_wait") return this.goOrWait(p, cell, upd);
        return this.activity(p, hs, w, String(a.activity ?? ""), upd);
      }
      case "compare": return this.compare(a, upd);
      case "trend": {
        const p = this.placeOf(a.place), cell = await this.cellOf(p);
        trendDecisions(this.book, p, cell, upd);
        const today = ilParts(now).date;
        for (const d of cell.daily.filter((x) => x.date >= today).slice(0, 7)) {
          const from = ilToDate(d.date, 0).toISOString(), to = ilToDate(d.date, 23, 59).toISOString();
          const base = { place: p.id, placeName: p.name, from, to, kind: "forecast" as const, source: "open-meteo", updated: upd };
          this.book.fact({ ...base, metric: "max", value: r(d.max), unit: "°", note: "טמפ' מקס'" });
          this.book.fact({ ...base, metric: "min", value: r(d.min), unit: "°", note: "טמפ' מינ'" });
          this.book.fact({ ...base, metric: "rain_prob", value: d.rainProb, unit: "%", note: "סיכוי גשם מרבי" });
          if (d.rainSum >= 0.1) this.book.fact({ ...base, metric: "rain_mm", value: d.rainSum, unit: "mm", note: "גשם ביום" });
        }
        return;
      }
      case "scan_country": return this.scan(a, upd);
      case "shabbat": return this.shabbat(a, upd);
      case "changes": {
        const p = this.placeOf(a.place), cell = await this.cellOf(p);
        const prev = await this.store.getPrevCell?.(p.cell);
        if (!prev) return "אין תחזית קודמת להשוואה.";
        const today = ilParts(now).date;
        let any = false;
        for (const d of cell.daily.filter((x) => x.date >= today).slice(0, 4)) {
          const o = prev.daily.find((x) => x.date === d.date);
          if (!o) continue;
          const base = { place: p.id, placeName: p.name, from: ilToDate(d.date, 0).toISOString(), to: ilToDate(d.date, 23, 59).toISOString(), kind: "estimate" as const, source: "mabachutz", updated: upd };
          if (Math.abs(d.max - o.max) >= 1.5) { any = true; this.book.fact({ ...base, metric: "delta", value: r(d.max - o.max), unit: "°", note: "שינוי במקס' לעומת התחזית הקודמת" }); }
          if (Math.abs(d.rainProb - o.rainProb) >= 25) { any = true; this.book.fact({ ...base, metric: "delta", value: d.rainProb - o.rainProb, unit: "%", note: "שינוי בסיכוי הגשם לעומת התחזית הקודמת" }); }
          const e1 = rainEpisodes(hoursIn(cell.hourly, base.from, base.to))[0], e0 = rainEpisodes(hoursIn(prev.hourly, base.from, base.to))[0];
          if (e1 && e0 && Math.abs(Date.parse(e1.from) - Date.parse(e0.from)) >= 3 * 3600_000) {
            any = true;
            this.book.fact({ ...base, kind: "forecast", source: "open-meteo", metric: "time", value: hhmm(e0.from), unit: "", at: e0.from, note: "תחילת הגשם בתחזית הקודמת" });
            this.book.fact({ ...base, kind: "forecast", source: "open-meteo", metric: "time", value: hhmm(e1.from), unit: "", at: e1.from, note: "תחילת הגשם בתחזית הנוכחית" });
          }
        }
        return any ? undefined : "אין שינויים משמעותיים מאז התחזית הקודמת.";
      }
      case "observations": {
        const p = this.placeOf(a.place), cell = await this.cellOf(p);
        const { ids } = await obsFacts(this.book, this.store, p, cell.hourly[nearestHourIndex(cell.hourly, now)], 15);
        return ids.length ? undefined : "אין מדידה עדכנית מתחנה קרובה.";
      }
    }
    throw new Error(`כלי לא מוכר: ${name}`);
  }

  // ---------- פעילות (גם לא מוגדרת) ----------
  private activity(p: Place, hs: Hour[], w: Window, text: string, upd: string): string {
    const q = norm(text);
    const prof: ActivityProfile = ACTIVITY_PROFILES.find((x) => hasWord(q, x.words)) ?? GENERAL_PROFILE;
    const v = judgeHours(hs, prof);
    const runs = goodRuns(v, prof.id === "laundry" ? 4 : 1);
    const share = v.filter((x) => x.ok).length / v.length;
    const obstacle = mainObstacle(v);
    const rf = rangeFacts(this.book, p, hs, w, upd);
    const conf = prof.id === "general" ? "low" : confidenceFor(this.book.now, w.from) === "high" ? "high" : "medium";
    const value = share >= 0.8 ? "good" : share >= 0.35 ? "mixed" : "poor";
    const text2 = value === "good" ? `מתאים ל${prof.label}` : value === "mixed" ? `מתאים חלקית ל${prof.label}` : `לא מתאים ל${prof.label}`;
    const ids = runs.slice(0, 2).map((x, i) => this.book.fact({ place: p.id, placeName: p.name, kind: "estimate", source: "mabachutz", updated: upd, metric: "time", value: `${x.from}–${x.to}`, unit: "", from: w.from, to: w.to, note: i === 0 ? "החלון המתאים ביותר בטווח" : "חלון חלופי" }).id);
    this.book.decision({ type: "comfort", value, text: text2 + (obstacle && value !== "good" ? ` (בעיקר בגלל ${obstacle})` : ""), because: [...rf, ...ids], place: p.id, placeName: p.name, from: w.from, to: w.to, confidence: conf });
    return `פרופיל הפעילות: ${prof.label}${prof.id === "general" ? " – התאמה כללית, יש להשתמש בשיקול דעת ולנסח בזהירות" : ""}. ספים: מורגש ${prof.minFeel}–${prof.maxFeel}, סיכוי גשם עד ${prof.maxRainProb}%, רוח עד ${prof.maxWind}.`;
  }

  // ---------- לצאת עכשיו או לחכות ----------
  private goOrWait(p: Place, cell: Cell, upd: string): string | void {
    const now = this.book.now.getTime();
    const hs = cell.hourly.filter((h) => { const t = Date.parse(h.at); return t >= now - 30 * 60_000 && t <= now + 5 * 3600_000; });
    const bad = (h: Hour) => h.rainProb >= 40 && h.rain >= 0.1;
    const h0 = hs[0];
    if (!h0) return "אין נתונים.";
    const ids = hourFacts(this.book, p, h0, upd, " עכשיו");
    if (bad(h0)) {
      const dry = hs.find((h) => !bad(h) && Date.parse(h.at) > now);
      if (dry) {
        const f = this.book.fact({ place: p.id, placeName: p.name, kind: "forecast", source: "open-meteo", updated: upd, metric: "time", value: hhmm(dry.at), unit: "", at: dry.at, note: "השעה שבה צפוי להתייבש" });
        this.book.decision({ type: "go_or_wait", value: "wait", text: "לחכות עד שיתייבש", because: [ids[3]!, f.id], place: p.id, placeName: p.name, from: h0.at, to: dry.at, confidence: "medium" });
      } else this.book.decision({ type: "go_or_wait", value: "go", text: "לא צפוי שיפור בשעות הקרובות – אין טעם לחכות", because: [ids[3]!], place: p.id, placeName: p.name, confidence: "medium" });
      return;
    }
    const wet = hs.find((h) => bad(h) && Date.parse(h.at) > now && Date.parse(h.at) <= now + 3 * 3600_000);
    if (wet) {
      const f = this.book.fact({ place: p.id, placeName: p.name, kind: "forecast", source: "open-meteo", updated: upd, metric: "time", value: hhmm(wet.at), unit: "", at: wet.at, note: "הגשם צפוי להתחיל" });
      this.book.decision({ type: "go_or_wait", value: "go", text: "לצאת עכשיו, לפני הגשם", because: [f.id], place: p.id, placeName: p.name, confidence: "medium" });
    } else this.book.decision({ type: "go_or_wait", value: "go", text: "אפשר לצאת – אין שינוי משמעותי בשעות הקרובות", because: [ids[1]!, ids[3]!], place: p.id, placeName: p.name, confidence: "high" });
  }

  // ---------- השוואה ----------
  private async compare(a: A, upd: string): Promise<string | void> {
    const places = (Array.isArray(a.places) ? a.places : []).slice(0, 3).map((x) => this.placeOf(x));
    const wins = (Array.isArray(a.windows) ? a.windows : []).slice(0, 3).map((x) => this.win(x as A));
    if (!places.length || !wins.length) throw new Error("צריך לפחות מקום אחד וטווח אחד");
    const rows: { label: string; p: Place; w: Window; minFeel: number; maxFeel: number; maxProb: number; maxWind: number; ids: string[] }[] = [];
    for (const p of places) {
      const cell = await this.cellOf(p);
      for (const w of wins) {
        const hs = hoursIn(cell.hourly, w.from, w.to);
        if (!hs.length) continue;
        const ids = rangeFacts(this.book, p, hs, w, upd);
        rows.push({ label: places.length > 1 ? p.name : this.book.when(w.from), p, w, minFeel: Math.min(...hs.map((h) => h.feel)), maxFeel: Math.max(...hs.map((h) => h.feel)), maxProb: Math.max(...hs.map((h) => h.rainProb)), maxWind: Math.max(...hs.map((h) => h.wind)), ids });
      }
    }
    if (rows.length < 2) return "אין מספיק נתונים להשוואה.";
    const pleasant = (x: (typeof rows)[number]) => -Math.abs((x.minFeel + x.maxFeel) / 2 - 22) - x.maxProb / 10 - x.maxWind / 10;
    const best = [...rows].sort((x, y) => pleasant(y) - pleasant(x))[0]!;
    const warm = [...rows].sort((x, y) => y.maxFeel - x.maxFeel)[0]!;
    const close = rows.every((x) => Math.abs(pleasant(x) - pleasant(best)) < 1.5);
    this.book.decision({ type: "best_place", value: close ? "similar" : best.label, text: close ? "דומה – אין הבדל משמעותי" : `נעים יותר: ${best.label}`, because: rows.flatMap((x) => x.ids.slice(0, 3)), place: best.p.id, placeName: best.p.name, from: best.w.from, to: best.w.to, confidence: confidenceFor(this.book.now, best.w.from) });
    this.book.decision({ type: "warmer", value: warm.label, text: `חם יותר: ${warm.label}`, because: rows.map((x) => x.ids[1]!), place: warm.p.id, placeName: warm.p.name, from: warm.w.from, to: warm.w.to, confidence: confidenceFor(this.book.now, warm.w.from) });
  }

  // ---------- חיפוש בארץ ----------
  private async scan(a: A, upd: string): Promise<string | void> {
    const s = await this.store.scan?.();
    if (!s) return "חיפוש בכל הארץ לא זמין כרגע.";
    const w = this.win(a), want = String(a.want);
    const idx = s.times.map((t, i) => ({ t: Date.parse(t), i })).filter((x) => x.t >= Date.parse(w.from) - 90 * 60_000 && x.t <= Date.parse(w.to)).map((x) => x.i);
    if (!idx.length) return "הטווח מחוץ לנתונים (עד 72 שעות).";
    const avg = (rows: number[][], c: number) => idx.reduce((sum, i) => sum + rows[c]![i]!, 0) / idx.length;
    const max = (rows: number[][], c: number) => Math.max(...idx.map((i) => rows[c]![i]!));
    const scored = s.cells.map((id, c) => {
      const feel = avg(s.feel, c), prob = max(s.rainProb, c), rain = idx.reduce((sum, i) => sum + s.rain[c]![i]!, 0), wind = max(s.wind, c), t = avg(s.t, c);
      const score = want === "pleasant" ? -Math.abs(feel - 22) - prob / 10 - wind / 10
        : want === "hot" ? t : want === "cold" ? -t : want === "rain" ? rain : want === "dry" ? -prob : wind;
      return { id, c, score, feel, prob, rain, wind, t };
    });
    // קיבוץ לפי הישוב הקרוב (עד 25 ק"מ) – "אזור X"; areas.json יחליף בהמשך (advisor-design 14, G)
    const groups = new Map<string, { p: Place; cells: typeof scored }>();
    for (const x of scored) {
      const cc = cellCenter(x.id);
      let best: { p: Place; d: number } | null = null;
      for (const p of this.store.places) { if (p.kind === "neighborhood") continue; const d = distanceKm(cc, p); if (!best || d < best.d) best = { p, d }; }
      if (!best || best.d > 25) continue;
      const g = groups.get(best.p.id) ?? { p: best.p, cells: [] };
      g.cells.push(x); groups.set(best.p.id, g);
    }
    const ranked = [...groups.values()].map((g) => ({ ...g, score: g.cells.reduce((s2, x) => s2 + x.score, 0) / g.cells.length })).sort((x, y) => y.score - x.score).slice(0, 3);
    const ids: string[] = [];
    for (const g of ranked) {
      const n = g.cells.length;
      const base = { place: g.p.id, placeName: `אזור ${g.p.name}`, from: w.from, to: w.to, kind: "forecast" as const, source: "open-meteo", updated: upd };
      const m = (k: "feel" | "prob" | "rain" | "wind" | "t") => g.cells.reduce((s2, x) => s2 + x[k], 0) / n;
      if (want === "rain" || want === "dry") ids.push(this.book.fact({ ...base, metric: want === "rain" ? "rain_mm" : "rain_prob", value: want === "rain" ? Math.round(m("rain") * 10) / 10 : r(m("prob")), unit: want === "rain" ? "mm" : "%", note: want === "rain" ? "גשם ממוצע באזור" : "סיכוי גשם מרבי ממוצע באזור" }).id);
      else if (want === "wind") ids.push(this.book.fact({ ...base, metric: "wind", value: r(m("wind")), unit: "קמ\"ש", note: "רוח מרבית ממוצעת באזור", label: windWord(m("wind")) }).id);
      else ids.push(this.book.fact({ ...base, metric: want === "pleasant" ? "feel" : "temp", value: r(want === "pleasant" ? m("feel") : m("t")), unit: "°", note: want === "pleasant" ? "מורגש ממוצע באזור" : "טמפ' ממוצעת באזור" }).id);
    }
    const top = ranked[0];
    if (top) this.book.decision({ type: "best_place", value: top.p.id, text: `מוביל: אזור ${top.p.name}`, because: ids, place: top.p.id, placeName: `אזור ${top.p.name}`, from: w.from, to: w.to, confidence: confidenceFor(this.book.now, w.from) });
    return `דירוג (${want}): ${ranked.map((g, i) => `${i + 1}. אזור ${g.p.name} (id=${g.p.id}, ${g.cells.length} תאים)`).join(" · ")}`;
  }

  // ---------- שבת ----------
  private async shabbat(a: A, upd: string): Promise<string | void> {
    const p = this.placeOf(a.place), cell = await this.cellOf(p);
    const times = this.store.meta.shabbat ?? [];
    const t = [...times].sort((x, y) => distanceKm(x, p) - distanceKm(y, p))[0];
    if (!t) return "אין זמני שבת.";
    const base = { place: p.id, placeName: p.name, kind: "estimate" as const, source: "hebcal", updated: upd };
    this.book.fact({ ...base, metric: "time", value: hhmm(t.in), unit: "", at: t.in, note: `כניסת שבת/חג (לפי ${t.city})` });
    this.book.fact({ ...base, metric: "time", value: hhmm(t.out), unit: "", at: t.out, note: `יציאת שבת/חג (לפי ${t.city})` });
    const d0 = ilParts(new Date(t.in)).date, d1 = ilParts(new Date(t.out)).date;
    for (let d = d0; d <= d1; d = addDays(d, 1)) dayFacts(this.book, p, cell, d, upd);
    const eve = hoursIn(cell.hourly, t.in, ilToDate(d0, 23).toISOString());
    if (eve.length) rangeFacts(this.book, p, eve, { from: t.in, to: ilToDate(d0, 23).toISOString() }, upd);
  }
}
