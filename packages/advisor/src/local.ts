/**
 * היועץ הדטרמיניסטי (spec 9.12, 10) – עונה בלי AI, ישירות מקבצי התא.
 * משמש: (1) גיבוי כשה-AI לא זמין או נכשל באימות, (2) היועץ בדפדפן כשאין שרת (גרסת Preview).
 * כל מספר בתשובה נלקח מהנתונים, וכל החלטה (לבוש, חלון, השוואה, "איפה") מחושבת בכללים מ-@mabachutz/core.
 * הניסוח קצר כברירת מחדל (9.15): שורה תחתונה + משפט נימוק. ההמחשה (גרף/טבלה/כרטיסים) מוצגת לפי בקשה.
 */
import {
  type Alert, type Block, type Cell, type Observation, type Hour, type MapAction, type Place, type Profile, type Scan, type WeatherCode,
  ACTIVITY_PROFILES, CLOTHING_LABEL, GENERAL_PROFILE, THRESHOLDS, addDays, clothingFor, dirWord, distanceKm, goodRuns,
  hebDayName, hhmm, hoursIn, ilParts, ilToDate, judgeHours, mainObstacle, nearestHourIndex, rainEpisodes, rainNext, trends,
  windWord,
} from "@mabachutz/core";
import { hasWord, norm } from "./hebrew.js";
import type { Intent } from "./intents.js";
import type { DataStore } from "./tools.js";
import { type When, beyondForecast, isNextWeek, isWeekSpan } from "./when.js";

export type LocalStore = DataStore & {
  meta: DataStore["meta"] & {
    shabbat?: { city: string; lat: number; lon: number; in: string; out: string }[] | undefined;
    alerts?: Alert[] | undefined;
    alertsOk?: boolean | undefined;
    closed?: { from: string; to: string; kind?: string }[] | undefined;
  };
  scan?: () => Promise<Scan | null>;
  /** מדידות אחרונות מתחנות השירות המטאורולוגי (obs.json), אם יש */
  obs?: () => Promise<Observation[] | null>;
};

export type LocalInput = {
  q: string;
  intent: Intent;
  place: Place | null;
  named: Place[];
  /** מקום נוסף מההקשר (נבחר במפה) – להשוואה "ופה לעומת..." */
  ctxPlace: Place | null;
  when: When | null;
  /** השאלה הקודמת, כשהייתה על פעילות – כדי ש"ומתי אני יכולה?" ימשיך את אותה פעילות */
  prev?: string | undefined;
  profile: Profile;
  store: LocalStore;
};

export type LocalOut = {
  blocks: Block[];
  actions: MapAction[];
  /** "כלים" שהחישוב השתמש בהם – לבלוק המקורות (רק מה ששימש בפועל) */
  ran: Set<string>;
  /** הטווח שהתשובה מתייחסת אליו – להקשר ולשאלות המשך */
  time?: { from: string; to?: string } | undefined;
  /** גרף שעתי מוצע להמחשה (9.15 – מוצג ב"עוד פרטים") */
  chart?: { cell: string; from: string; to: string } | undefined;
};

const r = Math.round;
const CODE_HE: Record<WeatherCode, string> = {
  clear: "בהיר", "partly-cloudy": "מעונן חלקית", cloudy: "מעונן", fog: "ערפל", drizzle: "טפטוף", "light-rain": "גשם קל",
  rain: "גשם", "heavy-rain": "גשם חזק", thunder: "סופת רעמים", snow: "שלג", dust: "אובך",
};
const ITEM_HE = { umbrella: "מטריה", "sun-hat": "כובע שמש", layers: "שכבה שאפשר להוריד", "kids-layers": "שכבות לילדים" } as const;

/** תווית יום לשימוש בתוך משפט: "היום" / "מחר" / "ביום שלישי" / "בשבת" */
export function dayPhrase(date: string, now: Date): string {
  const n = hebDayName(date, ilParts(now).date);
  if (n === "היום" || n === "מחר") return n;
  return n === "שבת" ? "בשבת" : `ביום ${n}`;
}

type Sum = { tMin: number; tMax: number; fMin: number; fMax: number; pMax: number; mm: number; wMax: number; dir: number; codes: WeatherCode[] };
function summarize(hs: Hour[]): Sum | null {
  if (!hs.length) return null;
  const by = (k: keyof Hour) => hs.map((h) => h[k] as number);
  const wMaxH = hs.reduce((a, h) => (h.wind > a.wind ? h : a), hs[0]!);
  return {
    tMin: Math.min(...by("t")), tMax: Math.max(...by("t")), fMin: Math.min(...by("feel")), fMax: Math.max(...by("feel")),
    pMax: Math.max(...by("rainProb")), mm: hs.reduce((a, h) => a + h.rain, 0), wMax: wMaxH.wind, dir: wMaxH.windDir, codes: hs.map((h) => h.code),
  };
}
const range = (a: number, b: number) => (r(a) === r(b) ? `${r(a)}°` : `${r(a)}°–${r(b)}°`);

/** גשם בטווח, במילים – לפי אפיזודות בתחזית השעתית (לא מדויק לדקות, 10.6) */
function rainPhrase(hs: Hour[], s: Sum): { short: string; detail: string | null; wet: boolean } {
  const eps = rainEpisodes(hs);
  if (eps.length) {
    const e = eps[0]!;
    const span = `${hhmm(e.from)}–${hhmm(e.to)}`;
    const heavy = s.mm >= 8 ? "גשם חזק" : s.mm >= 2 ? "גשם" : "גשם קל";
    return { short: `${heavy} צפוי בערך ${span}`, detail: `סיכוי לגשם עד ${r(s.pMax)}%${eps.length > 1 ? ", ושוב בהמשך" : ""}.`, wet: true };
  }
  if (s.pMax >= 30) return { short: "ייתכן טפטוף קל", detail: `סיכוי לגשם עד ${r(s.pMax)}%.`, wet: false };
  return { short: "יבש", detail: null, wet: false };
}

function windPhrase(s: Sum): string | null {
  if (s.wMax < 25) return null;
  return `רוח ${dirWord(s.dir)} ${windWord(s.wMax)}, עד ${r(s.wMax)} קמ"ש.`;
}

/** חלקי יום בטווח – "בבוקר 9°, בצהריים 14°, בערב 11°" */
function partsPhrase(cell: Cell, date: string, now: Date): string | null {
  const parts = [{ h: 8, w: "בבוקר" }, { h: 13, w: "בצהריים" }, { h: 19, w: "בערב" }];
  const out: string[] = [];
  for (const p of parts) {
    const at = ilToDate(date, p.h);
    if (at.getTime() < now.getTime() - 3600_000) continue;
    const i = nearestHourIndex(cell.hourly, at);
    const h = cell.hourly[i];
    if (!h || Math.abs(Date.parse(h.at) - at.getTime()) > 2 * 3600_000) continue;
    out.push(`${p.w} ${r(h.t)}°`);
  }
  return out.length >= 2 ? `${out.join(", ")}.` : null;
}

/** הטווח לשאלה בלי זמן מפורש: שארית היום, ובערב – מחר */
function defaultWindow(now: Date, intent: Intent): When {
  const { hour, date } = ilParts(now);
  if (intent === "now") return { from: now.toISOString(), label: "עכשיו" };
  if (hour >= 20) { const d = addDays(date, 1); return { from: ilToDate(d, 7).toISOString(), to: ilToDate(d, 20).toISOString(), label: "מחר" }; }
  return { from: now.toISOString(), to: ilToDate(date, Math.max(hour + 4, 20)).toISOString(), label: "היום" };
}

// ── אזהרות רשמיות לפי אזור גס (9.8.5) ─────────────────────────────
function regionWords(p: Place): string[] {
  const w = ["בכל הארץ", "ברוב חלקי הארץ"];
  if (p.lat > 32.4) w.push("צפון", "הגליל", "גליל", "גולן", "כרמל", "עמקים", "מישור החוף הצפוני", "הרי הצפון");
  if (p.lat > 31.3 && p.lat <= 32.45 && p.lon < 35.0) w.push("מישור החוף המרכזי", "מישור החוף", "השפלה", "שפלה");
  if (p.lat > 31.3 && p.lat <= 32.45 && p.lon >= 34.95) w.push("הרי המרכז", "ירושלים", "השומרון", "הרי יהודה", "הר חברון");
  if (p.lon >= 35.3 && p.lat > 30.8 && p.lat <= 32.5) w.push("ים המלח", "מדבר יהודה", "בקעת הירדן", "ספר מדבר יהודה", "בקעה");
  if (p.lat <= 31.45) w.push("נגב", "הר הנגב", "צפון הנגב", "ערבה", "אילת", "דרום");
  if (p.lat <= 31.8 && p.lon < 34.75) w.push("מישור החוף הדרומי");
  return w;
}
export function alertsFor(p: Place | null, alerts: Alert[] | undefined, now: Date, sea = false): Alert[] {
  if (!alerts?.length) return [];
  return alerts.filter((a) => {
    if (a.until && Date.parse(a.until) < now.getTime()) return false;
    const t = `${a.title} ${a.text}`;
    if (/ים גבוה|גלים|ספינות|לרחצה/.test(t) && !sea) return false;
    if (!p) return /בכל הארץ/.test(t);
    return regionWords(p).some((w) => t.includes(w));
  });
}
const alertBlock = (a: Alert): Block => ({ type: "alert", title: a.title, text: a.text, level: a.level, url: a.url });

// ── התשובה ──────────────────────────────────────────────────────
export async function localAnswer(inp: LocalInput): Promise<LocalOut> {
  const { store, q } = inp;
  const now = store.now;
  const nq = norm(q);
  const ran = new Set<string>();
  const out: LocalOut = { blocks: [], actions: [], ran };
  const cellOf = async (p: Place) => { const c = await store.getCell(p.cell); if (!c) throw new Error("no cell"); return c; };

  // ---- "איפה בארץ" (8.6) ----
  if (inp.intent === "where" || (inp.intent === "compare" && inp.named.length < 2 && !inp.ctxPlace && hasWord(nq, ["איפה"]))) {
    return where(inp, out);
  }

  const p = inp.place;
  if (!p) { out.blocks.push({ type: "headline", text: "על איזה מקום לבדוק? בחרו מקום במפה או כתבו שם ישוב." }); return out; }

  // ---- השוואה בין מקומות ----
  const cmpPlaces = inp.named.length >= 2 ? inp.named : inp.named.length === 1 && inp.ctxPlace && inp.ctxPlace.cell !== inp.named[0]!.cell ? [inp.ctxPlace, inp.named[0]!] : [];
  if (inp.intent === "compare" && cmpPlaces.length >= 2) return compare(inp, cmpPlaces.slice(0, 3), out);

  const cell = await cellOf(p);
  const sea = hasWord(nq, ["ים", "חוף", "לשחות", "גלים"]);
  for (const a of alertsFor(p, store.meta.alerts, now, sea).slice(0, 2)) out.blocks.push(alertBlock(a));

  if (hasWord(nq, ["רוח", "רוחות", "נחלשת", "נחלש", "מתחזקת", "סוער", "תריסים"]) && ["forecast", "now", "explain"].includes(inp.intent)) return wind(inp, p, cell, out);
  const span = isWeekSpan(q) && !inp.when;
  // "מתי יהיה הכי קר/חם" – קיצון בטווח התחזית, לא "עכשיו"
  if (["forecast", "now", "explain"].includes(inp.intent) && hasWord(nq, ["הכי קר", "הכי חם", "הקר ביותר", "החם ביותר", "הכי קרה", "הכי חמה", "הכי קרים", "הכי חמים"])) return extremes(inp, p, cell, out);
  if (inp.intent === "activity" && span) return activity(inp, p, cell, out);
  if (inp.intent === "rain" && span) return week(inp, p, cell, out);
  if (inp.intent === "activity" && hasWord(nq, ["לצאת", "יוצא", "יוצאת"]) && !hasWord(nq, ["מתי", "איזה", "להליכה", "לטיול", "לריצה"]) && (hasWord(nq, ["עכשיו", "עוד מעט", "בקרוב", "לחכות"]) || !inp.when)) return goOut(inp, p, cell, out);
  switch (inp.intent) {
    case "shabbat": return shabbat(inp, p, cell, out);
    case "clothing": return clothing(inp, p, cell, out);
    case "activity": return activity(inp, p, cell, out);
    case "rain": return rain(inp, p, cell, out);
    case "explain": return explain(inp, p, cell, out);
    case "change": return change(inp, p, cell, out);
    default: {
      if (hasWord(nq, ["השבוע", "שבוע", "התחממות", "התקררות", "גל", "בימים הקרובים", "סוף השבוע", "מגמה"]) && !inp.when?.to) return week(inp, p, cell, out);
      if (inp.when && inp.when.label !== "עכשיו") return forecast(inp, p, cell, inp.when, out);
      return nowAnswer(p, cell, out, now, nearestObs(await inp.store.obs?.().catch(() => null), p, now));
    }
  }
}

/** תחנה קרובה (עד 8 ק"מ) עם מדידת טמפרטורה מהשעה האחרונה – אחרת אין */
export function nearestObs(list: Observation[] | null | undefined, at: { lat: number; lon: number }, now: Date, maxKm = 8, maxMin = 60): { o: Observation & { t: number }; km: number; ageMin: number } | null {
  let best: { o: Observation & { t: number }; km: number; ageMin: number } | null = null;
  for (const o of list ?? []) {
    if (o.t == null) continue;
    const ageMin = (now.getTime() - Date.parse(o.at)) / 60_000;
    if (ageMin > maxMin || ageMin < -10) continue;
    const km = distanceKm(o, at);
    if (km <= maxKm && (!best || km < best.km)) best = { o: o as Observation & { t: number }, km, ageMin: Math.max(0, ageMin) };
  }
  return best;
}

function nowAnswer(p: Place, cell: Cell, out: LocalOut, now: Date, ob: ReturnType<typeof nearestObs> = null): LocalOut {
  const h = cell.hourly[nearestHourIndex(cell.hourly, now)]!;
  out.ran.add("get_now");
  if (ob) {
    // מדידה – מסומנת במפורש כמדידה, והתחזית מוצגת כתחזית (כלל 6)
    out.ran.add("get_observation");
    out.blocks.push({ type: "headline", text: `${r(ob.o.t)}° עכשיו, לפי מדידה.` });
    const where = ob.km < 1.5 ? "בתחנת מדידה של השירות המטאורולוגי" : `בתחנת מדידה של השירות המטאורולוגי, ${r(ob.km)} ק"מ מכאן`;
    out.blocks.push({ type: "text", text: `${p.name}: נמדד ${where}, לפני ${Math.max(1, r(ob.ageMin))} דקות. בתחזית לשעה הזו: ${CODE_HE[h.code]}, מורגש ${r(h.feel)}°.` });
    out.blocks.push({ type: "followups", items: ["מה ללבוש היום?", ilParts(now).hour >= 17 ? "איך יהיה מחר?" : "יהיה גשם היום?"] });
    return out;
  }
  const gap = h.feel - h.t;
  out.blocks.push({ type: "headline", text: `${r(h.t)}°, ${CODE_HE[h.code]}${Math.abs(gap) >= 1.5 ? `. מורגש ${r(h.feel)}°` : ""}.` });
  const today = ilParts(now).date;
  const s = summarize(hoursIn(cell.hourly, now.toISOString(), ilToDate(today, 23).toISOString()));
  const rest = s && s.tMax - h.t >= 2 ? ` עד ${r(s.tMax)}° בהמשך היום.` : "";
  out.blocks.push({ type: "text", text: `${p.name}, תחזית לשעה הזו. ${cell.derived.sentence}${rest}`.trim() });
  out.blocks.push({ type: "followups", items: ["מה ללבוש היום?", ilParts(now).hour >= 17 ? "איך יהיה מחר?" : "יהיה גשם היום?"] });
  return out;
}

function forecast(inp: LocalInput, p: Place, cell: Cell, w: When, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const to = w.to ?? new Date(Date.parse(w.from) + 3600_000).toISOString();
  const hs = hoursIn(cell.hourly, w.from, to);
  const date = ilParts(new Date(w.from)).date;
  out.time = { from: w.from, ...(w.to ? { to: w.to } : {}) };
  // מעבר ל-72 השעות – יש רק נתון כל 3 שעות; אם אין שעות כלל – יומי
  if (!hs.length) {
    const d = cell.daily.find((x) => x.date === date);
    if (!d) { out.blocks.push({ type: "headline", text: "אין לי תחזית לזמן הזה – התחזית מגיעה עד שבוע קדימה." }); return out; }
    out.ran.add("get_daily");
    out.blocks.push({ type: "headline", text: `${dayPhrase(date, now)}: ${range(d.min, d.max)}, ${d.rainProb >= 40 ? "ייתכן גשם" : "כנראה יבש"}.` });
    out.blocks.push({ type: "text", text: `${p.name}. מורגש ${range(d.feelMin, d.feelMax)}${d.rainProb >= 40 ? `, סיכוי לגשם עד ${r(d.rainProb)}%` : ""}.` });
    out.blocks.push({ type: "day_cards", cell: cell.id, dates: [date] });
    return out;
  }
  out.ran.add("get_hourly");
  const s = summarize(hs)!;
  const single = !w.to || hs.length <= 2;
  if (single) {
    const h = hs[0]!;
    out.blocks.push({ type: "headline", text: `${w.label ? `${w.label}: ` : ""}${r(h.t)}°, ${CODE_HE[h.code]}.` });
    out.blocks.push({ type: "text", text: `${p.name}. מורגש ${r(h.feel)}°${h.rainProb >= 30 ? `, סיכוי לגשם ${r(h.rainProb)}%` : ""}${h.wind >= 25 ? `, רוח ${windWord(h.wind)}` : ""}.` });
  } else {
    const rp = rainPhrase(hs, s);
    out.blocks.push({ type: "headline", text: `${w.label || dayPhrase(date, now)}: ${range(s.tMin, s.tMax)}, ${rp.short}.` });
    const bits = [partsPhrase(cell, date, now) ?? `מורגש ${range(s.fMin, s.fMax)}.`, rp.detail, windPhrase(s)].filter(Boolean);
    out.blocks.push({ type: "text", text: `${p.name}. ${bits.join(" ")}` });
    out.chart = { cell: cell.id, from: w.from, to };
  }
  out.blocks.push({ type: "followups", items: ["מה ללבוש?", "ומה בערב?"] });
  return out;
}

function clothing(inp: LocalInput, p: Place, cell: Cell, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const w = inp.when && inp.when.label !== "עכשיו" ? inp.when : defaultWindow(now, "clothing");
  const to = w.to ?? new Date(Date.parse(w.from) + 3 * 3600_000).toISOString();
  const hs = hoursIn(cell.hourly, w.from, to);
  out.ran.add("get_clothing");
  out.time = { from: w.from, to };
  if (!hs.length) { out.blocks.push({ type: "headline", text: "אין לי עדיין תחזית שעתית לזמן הזה." }); return out; }
  const kids = inp.profile.kids || hasWord(norm(inp.q), ["ילדים", "הילדים", "ילד", "לגן", "גן", "תינוק"]);
  const c = clothingFor(hs, { ...inp.profile, kids });
  const s = summarize(hs)!;
  const items = c.items.filter((i) => i !== "kids-layers").map((i) => ITEM_HE[i]);
  const nq = norm(inp.q);
  const coatLevels = ["light-coat", "warm-coat", "warm-coat-plus"];
  const wear = `${CLOTHING_LABEL[c.level]}${items.length ? ` + ${items.join(" ו")}` : ""}`;
  let head = `${wear}.`;
  if (hasWord(nq, ["מטריה", "מטרייה"]) && !hasWord(nq, ["ללבוש", "מעיל"])) head = c.items.includes("umbrella") ? `כן, כדאי מטריה. ${CLOTHING_LABEL[c.level]}.` : `לא צריך מטריה. ${CLOTHING_LABEL[c.level]} מספיק.`;
  else if (hasWord(nq, ["מעיל"]) && !hasWord(nq, ["ללבוש", "להלביש"])) head = coatLevels.includes(c.level) ? `כן, כדאי ${CLOTHING_LABEL[c.level]}.` : `לא צריך מעיל: ${wear}.`;
  out.blocks.push({ type: "headline", text: head });
  const why = [`${p.name} ${w.label || dayPhrase(ilParts(new Date(w.from)).date, now)}: מורגש ${range(s.fMin, s.fMax)}.`];
  if (c.items.includes("umbrella")) why.push(`סיכוי לגשם עד ${r(s.pMax)}%.`);
  if (c.items.includes("layers")) why.push("שכבה שאפשר להוריד – ההפרש בין הבוקר לצהריים גדול.");
  if (kids) why.push("לילדים – שכבה נוספת לגן.");
  if (inp.profile.cold === "sensitive") why.push("לקחתי בחשבון שקר לכם בקלות.");
  out.blocks.push({ type: "text", text: why.join(" ") });
  if (w.to) out.chart = { cell: cell.id, from: w.from, to };
  out.blocks.push({ type: "followups", items: [w.label === "מחר" ? "ומה בערב?" : "ומחר בבוקר?", "צריך מטריה?"] });
  return out;
}

function rain(inp: LocalInput, p: Place, cell: Cell, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const nq = norm(inp.q);
  out.ran.add("get_rain_next");
  out.actions.push({ type: "show_layer", layer: "rain" });
  // "פרקי הגשם מעכשיו עד מחר", "רצוף בלי הפוגות?" – סקירה של כל פרקי הגשם בטווח, לא רק הקרוב
  const longWhen = !!inp.when?.to && Date.parse(inp.when.to) - Date.parse(inp.when.from) > 14 * 3600_000;
  if (hasWord(nq, ["פרקי", "פרקים", "סקירה", "רצוף", "רציף", "ברציפות", "הפוגות", "בלי הפוגה", "הפסקות", "עד מחר", "לאורך"]) || longWhen) return rainOverview(inp, p, cell, out);
  const ending = hasWord(nq, ["נגמר", "ייגמר", "יגמר", "ייפסק", "יפסק", "הפוגה", "יפסיק", "מפסיק", "יתבהר", "נגמרים"]);
  if (inp.when && inp.when.label !== "עכשיו") {
    const to = inp.when.to ?? new Date(Date.parse(inp.when.from) + 3600_000).toISOString();
    const hs = hoursIn(cell.hourly, inp.when.from, to);
    out.time = { from: inp.when.from, ...(inp.when.to ? { to: inp.when.to } : {}) };
    const s = summarize(hs);
    if (!s) return forecast(inp, p, cell, inp.when, out);
    const rp = rainPhrase(hs, s);
    out.blocks.push({ type: "headline", text: rp.wet ? `כן, ${rp.short} ${inp.when.label}.` : s.pMax >= 30 ? `ייתכן טפטוף קל ${inp.when.label}, אבל כנראה יבש.` : `לא צפוי גשם ${inp.when.label}.` });
    out.blocks.push({ type: "text", text: `${p.name}. ${rp.detail ?? `סיכוי לגשם עד ${r(s.pMax)}%.`} הערכה לפי התחזית השעתית.` });
    out.chart = { cell: cell.id, from: inp.when.from, to };
    out.blocks.push({ type: "followups", items: ["צריך מטריה?", "איפה יורד גשם עכשיו?"] });
    return out;
  }
  const cur = cell.hourly[nearestHourIndex(cell.hourly, now)]!;
  const next12 = hoursIn(cell.hourly, now.toISOString(), new Date(now.getTime() + 12 * 3600_000).toISOString());
  const wetNow = cur.rain >= THRESHOLDS.rainMm && cur.rainProb >= THRESHOLDS.rainProbForNext;
  if (wetNow || ending) {
    const eps = rainEpisodes(next12);
    const end = eps[0] && Date.parse(eps[0].from) <= now.getTime() + 3600_000 ? eps[0].to : null;
    if (wetNow && end) {
      out.blocks.push({ type: "headline", text: `הגשם צפוי להיחלש בערך ב-${hhmm(end)}.` });
      // הגשם הבא – עד מחר בערב, לא רק 12 שעות (אחרת "אחר כך יבש" כשמחר שוב יורד)
      const today = ilParts(now).date, tomorrow = addDays(today, 1);
      const later = rainEpisodes(hoursIn(cell.hourly, now.toISOString(), ilToDate(tomorrow, 22).toISOString()))[1];
      const day = (iso: string) => (ilParts(new Date(iso)).date === today ? "" : "מחר ");
      out.blocks.push({ type: "text", text: `${p.name}. ${later ? `גשם נוסף צפוי בערך ${day(later.from)}${hhmm(later.from)}–${hhmm(later.to)}.` : "אחר כך כנראה יבש עד מחר בערב."} הערכה לפי התחזית השעתית – לא מדויק לדקות.` });
      out.blocks.push({ type: "followups", items: ["מה ללבוש?", "איך יהיה מחר?"] });
      return out;
    }
  }
  const rn = rainNext(cell.hourly, now);
  if (rn) {
    out.blocks.push({ type: "headline", text: ending ? `הגשם צפוי להיגמר בערך ב-${hhmm(rn.to)}.` : `גשם צפוי בערך ${hhmm(rn.from)}–${hhmm(rn.to)}.` });
    const s = summarize(hoursIn(cell.hourly, rn.from, rn.to));
    out.blocks.push({ type: "text", text: `${p.name}. ${s ? `סיכוי לגשם עד ${r(s.pMax)}%. ` : ""}הערכה לפי התחזית השעתית – לא מדויק לדקות.` });
    out.time = { from: rn.from, to: rn.to };
    out.chart = { cell: cell.id, from: now.toISOString(), to: new Date(now.getTime() + 12 * 3600_000).toISOString() };
  } else {
    const tomorrow = cell.daily.find((d) => d.date === addDays(ilParts(now).date, 1));
    out.blocks.push({ type: "headline", text: `לא צפוי גשם ב-${THRESHOLDS.rainHorizonHours} השעות הקרובות.` });
    out.blocks.push({ type: "text", text: `${p.name}.${tomorrow ? ` מחר: ${tomorrow.rainProb >= 40 ? `סיכוי לגשם עד ${r(tomorrow.rainProb)}%` : "גם כנראה יבש"}.` : ""}` });
  }
  out.blocks.push({ type: "followups", items: ["איך יהיה מחר?", "איפה יורד גשם עכשיו?"] });
  return out;
}

function activity(inp: LocalInput, p: Place, cell: Cell, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const nq = norm(inp.q);
  const pq = norm(inp.prev ?? "");
  const prof = ACTIVITY_PROFILES.find((a) => hasWord(nq, a.words)) ?? ACTIVITY_PROFILES.find((a) => hasWord(pq, a.words))
    ?? (hasWord(nq, ["לצאת", "יציאה", "לטייל"]) || hasWord(pq, ["לצאת", "יציאה", "לטייל"]) ? ACTIVITY_PROFILES.find((a) => a.id === "walk")! : GENERAL_PROFILE);
  const { hour, date: today } = ilParts(now);
  if (hasWord(nq, ["איזה יום", "באיזה יום", "איזה יומ"]) || (isWeekSpan(inp.q) && !inp.when)) return bestDay(inp, p, cell, prof, out);
  const date = inp.when ? ilParts(new Date(inp.when.from)).date : hour >= 19 ? addDays(today, 1) : today;
  // שעות היום לפעילות: כביסה 08–17, ישיבה בחוץ עד 22, השאר 07–19
  const [h0, h1] = prof.id === "laundry" ? [8, 17] : prof.id === "sit-outside" ? [8, 22] : [7, 19];
  const until = hasWord(nq, ["עד"]) && inp.when && Date.parse(inp.when.from) > now.getTime();
  const label = until ? `עד ${inp.when!.label.replace(/^ב/, "ה")}` : inp.when?.label || dayPhrase(date, now);
  let from = until ? now.toISOString() : inp.when?.to ? inp.when.from : new Date(Math.max(ilToDate(date, h0).getTime(), now.getTime())).toISOString();
  const end = activityEnd(date, p, prof.id, h1, inp.store.meta.closed);
  let to = until ? inp.when!.from : inp.when?.to ?? new Date(end).toISOString();
  // "היום"/"מחר" כיום שלם ← רק שעות האור הרלוונטיות לפעילות
  if (Date.parse(to) - Date.parse(from) >= 12 * 3600_000) {
    const f2 = Math.max(Date.parse(from), ilToDate(date, h0).getTime()), t2 = Math.min(Date.parse(to), end);
    if (t2 - f2 >= 2 * 3600_000) { from = new Date(f2).toISOString(); to = new Date(t2).toISOString(); }
  }
  const hs = hoursIn(cell.hourly, from, to);
  out.ran.add("get_activity_windows");
  out.time = { from, to };
  if (!hs.length) { out.blocks.push({ type: "headline", text: "אין לי תחזית שעתית לזמן הזה." }); return out; }
  const v = judgeHours(hs, prof);
  const runs = goodRuns(v, prof.id === "laundry" ? 3 : 1);
  const best = runs[0];
  if (best) {
    const inRun = hs.filter((h) => { const x = hhmm(h.at); return x >= best.from && x < best.to; });
    const s = summarize(inRun.length ? inRun : hs)!;
    const share = v.filter((x) => x.ok).length / v.length;
    const head = share >= 0.8 ? `כן, מתאים ${label}. הכי טוב ${best.from}–${best.to}.` : `חלקית: הכי טוב ${label} ${best.from}–${best.to}.`;
    out.blocks.push({ type: "headline", text: head });
    const alt = runs[1] ? ` חלופה: ${runs[1].from}–${runs[1].to}.` : "";
    const ob = mainObstacle(v);
    out.blocks.push({ type: "text", text: `${p.name}. מורגש ${range(s.fMin, s.fMax)}${s.pMax >= 20 ? `, סיכוי לגשם עד ${r(s.pMax)}%` : ", בלי גשם"}.${alt}${ob && runs.length < 3 ? ` בשאר השעות – ${ob === "גשם" ? "גשם" : ob === "קר" ? "קר מדי" : ob === "חם" ? "חם מדי" : ob === "רוח" ? "רוח חזקה" : ob === "לח" ? "לח מדי" : ob}.` : ""} הערכה של מה בחוץ.` });
  } else if (mainObstacle(v) === "קר" && ["walk", "kids-out", "bike", "photo", "general"].includes(prof.id) && v.some((x) => !x.why.includes("גשם") && !x.why.includes("רוח"))) {
    // קר כל היום – מציעים את השעות הכי נוחות, עם לבוש מתאים
    const dry = hs.filter((h, i) => v[i]!.why.every((w) => w === "קר"));
    const warm = [...dry].sort((a, b) => b.feel - a.feel).slice(0, 3).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const c = clothingFor(warm, inp.profile);
    const a = warm[0]!, z = warm[warm.length - 1]!;
    out.blocks.push({ type: "headline", text: `פחות מתאים – קר ${label}. אם יוצאים, הכי נוח ${hhmm(a.at)}–${hhmm(new Date(Date.parse(z.at) + 3600_000).toISOString())}.` });
    out.blocks.push({ type: "text", text: `${p.name}. מורגש עד ${r(Math.max(...warm.map((h) => h.feel)))}° בשעות האלה, בלי גשם. כדאי ${CLOTHING_LABEL[c.level]}. הערכה של מה בחוץ.` });
  } else {
    const ob = mainObstacle(v);
    const s = summarize(hs)!;
    const why = ob === "גשם" ? `גשם רוב הזמן (סיכוי עד ${r(s.pMax)}%)` : ob === "קר" ? `${s.fMax >= 15 ? "קריר" : "קר"} מדי (מורגש ${range(s.fMin, s.fMax)})` : ob === "חם" ? `חם מדי (מורגש עד ${r(s.fMax)}°)` : ob === "רוח" ? `רוח חזקה (עד ${r(s.wMax)} קמ"ש)` : ob === "לח" ? "לח מדי לייבוש" : "התנאים לא מתאימים";
    out.blocks.push({ type: "headline", text: `לא כדאי ${label}: ${why}.` });
    const nextDay = addDays(date, 1);
    const hs2 = hoursIn(cell.hourly, ilToDate(nextDay, 6).toISOString(), ilToDate(nextDay, 21).toISOString());
    const r2 = goodRuns(judgeHours(hs2, prof), prof.id === "laundry" ? 3 : 1)[0];
    out.blocks.push({ type: "text", text: `${p.name}.${r2 ? ` ${dayPhrase(nextDay, now)} נראה טוב יותר: ${r2.from}–${r2.to}.` : ""} הערכה של מה בחוץ.` });
  }
  out.chart = { cell: cell.id, from, to };
  out.blocks.push({ type: "followups", items: ["מה ללבוש?", "ומחר?"] });
  return out;
}

async function compare(inp: LocalInput, ps: Place[], out: LocalOut): Promise<LocalOut> {
  const now = inp.store.now;
  const w = inp.when && inp.when.label !== "עכשיו" ? inp.when : null;
  const from = w?.from ?? now.toISOString();
  const to = w?.to ?? new Date(Date.parse(from) + 3600_000).toISOString();
  const rows: { id: string; name: string; t: number; feel: number; rainProb: number; wind: number; score: number }[] = [];
  for (const p of ps) {
    const c = await inp.store.getCell(p.cell);
    if (!c) continue;
    const hs = hoursIn(c.hourly, from, to);
    const use = hs.length ? hs : [c.hourly[nearestHourIndex(c.hourly, new Date(from))]!];
    const avg = (k: "t" | "feel") => use.reduce((a, h) => a + h[k], 0) / use.length;
    const row = { id: p.id, name: p.name, t: r(avg("t")), feel: r(avg("feel")), rainProb: r(Math.max(...use.map((h) => h.rainProb))), wind: r(Math.max(...use.map((h) => h.wind))) };
    rows.push({ ...row, score: -Math.abs(row.feel - 22) - row.rainProb / 10 - Math.max(0, row.wind - 15) / 5 });
  }
  out.ran.add("compare_places");
  if (rows.length < 2) { out.blocks.push({ type: "headline", text: "לא הצלחתי להשוות – חסרים נתונים לאחד המקומות." }); return out; }
  const sorted = [...rows].sort((a, b) => b.score - a.score);
  const best = sorted[0]!, second = sorted[1]!;
  const close = best.score - second.score < 1;
  const nq = norm(inp.q);
  const warmQ = hasWord(nq, ["חם יותר", "חמים יותר"]), coldQ = hasWord(nq, ["קר יותר"]);
  const label = w?.label ? ` ${w.label}` : "";
  let head: string;
  if (warmQ || coldQ) {
    const s = [...rows].sort((a, b) => (warmQ ? b.t - a.t : a.t - b.t));
    head = s[0]!.t === s[1]!.t ? `אותה טמפרטורה${label}: ${s[0]!.t}°.` : `${warmQ ? "חם" : "קר"} יותר ב${s[0]!.name}${label}: ${s[0]!.t}° לעומת ${s[1]!.t}°.`;
  } else head = close ? `דומה בשני המקומות${label}.` : `נעים יותר ב${best.name}${label}.`;
  out.blocks.push({ type: "headline", text: head });
  out.blocks.push({ type: "compare_table", rows: rows.map(({ score: _s, ...x }) => x), best: close ? null : best.id, at: from });
  const desc = (x: (typeof rows)[number]) => `ב${x.name} מורגש ${x.feel}°${x.rainProb >= 30 ? ` וסיכוי לגשם ${x.rainProb}%` : ", בלי גשם"}${x.wind >= 25 ? `, רוח עד ${x.wind} קמ"ש` : ""}`;
  out.blocks.push({ type: "text", text: `${desc(best)}; ${desc(second)}.${w ? "" : " לפי התחזית לשעה הקרובה."}` });
  out.actions.push({ type: "compare", places: rows.map((x) => x.id) });
  if (w) { out.actions.push({ type: "set_time", from, ...(w.to ? { to: w.to } : {}) }); out.time = { from, ...(w.to ? { to: w.to } : {}) }; }
  out.blocks.push({ type: "followups", items: ["ומה בערב?", `מה ללבוש ב${best.name}?`] });
  return out;
}

async function where(inp: LocalInput, out: LocalOut): Promise<LocalOut> {
  const now = inp.store.now;
  const nq = norm(inp.q);
  const want = hasWord(nq, ["גשם", "יורד", "גשום", "רטוב"]) ? "rain" : hasWord(nq, ["חם", "חמים", "החם"]) ? "hot" : hasWord(nq, ["קר", "קרה", "הקר", "קרים"]) ? "cold"
    : hasWord(nq, ["רוח", "סוער"]) ? "wind" : hasWord(nq, ["יבש"]) ? "dry" : "pleasant";
  const scan = await inp.store.scan?.();
  const at = inp.when?.to ? new Date((Date.parse(inp.when.from) + Date.parse(inp.when.to)) / 2) : inp.when ? new Date(inp.when.from) : now;
  out.ran.add("get_now");
  out.actions.push({ type: "show_layer", layer: want === "rain" || want === "dry" ? "rain" : "temperature" }, { type: "fit", israel: true });
  if (inp.when) { out.actions.push({ type: "set_time", from: at.toISOString() }); out.time = { from: inp.when.from, ...(inp.when.to ? { to: inp.when.to } : {}) }; }
  else out.actions.push({ type: "set_time", from: now.toISOString() });
  // ערך לכל ישוב (תא אחד לכל ישוב; ישובים באותו תא – הראשון)
  type V = { p: Place; t: number; feel: number; rain: number; prob: number; wind: number };
  const vals: V[] = [];
  const seen = new Set<string>();
  const pl = inp.store.places.filter((p) => p.kind === "city" || p.kind === "town");
  if (scan) {
    let k = 0, best = Infinity;
    scan.times.forEach((t, i) => { const d = Math.abs(Date.parse(t) - at.getTime()); if (d < best) { best = d; k = i; } });
    const idx = new Map(scan.cells.map((c, i) => [c, i]));
    for (const p of pl) {
      const i = idx.get(p.cell);
      if (i == null || seen.has(p.cell)) continue;
      seen.add(p.cell);
      vals.push({ p, t: scan.t[i]![k]!, feel: scan.feel[i]![k]!, rain: scan.rain[i]![k]!, prob: scan.rainProb[i]![k]!, wind: scan.wind[i]![k]! });
    }
  } else {
    for (const p of pl) {
      if (seen.has(p.cell)) continue;
      seen.add(p.cell);
      const c = await inp.store.getCell(p.cell);
      if (!c) continue;
      const h = c.hourly[nearestHourIndex(c.hourly, at)]!;
      vals.push({ p, t: h.t, feel: h.feel, rain: h.rain, prob: h.rainProb, wind: h.wind });
    }
  }
  if (!vals.length) { out.blocks.push({ type: "headline", text: "אין לי כרגע נתונים לכל הארץ." }); return out; }
  const when = inp.when?.label ? ` ${inp.when.label}` : " עכשיו";
  const list = (xs: V[], f: (v: V) => string) => xs.map((v) => `${v.p.name}${f(v)}`).join(", ");
  if (want === "rain" || want === "dry") {
    const wet = vals.filter((v) => v.rain >= 0.2 && v.prob >= 40).sort((a, b) => b.rain - a.rain);
    if (!wet.length) {
      out.blocks.push({ type: "headline", text: `לא צפוי גשם בערים הגדולות${when}.` });
      const maybe = vals.filter((v) => v.prob >= 30).sort((a, b) => b.prob - a.prob).slice(0, 3);
      out.blocks.push({ type: "text", text: maybe.length ? `סיכוי קטן לטפטוף: ${list(maybe, (v) => ` (${r(v.prob)}%)`)}.` : "יבש כמעט בכל הארץ לפי התחזית." });
    } else {
      out.blocks.push({ type: "headline", text: `גשם${when} בעיקר ב: ${wet.slice(0, 4).map((v) => v.p.name).join(", ")}.` });
      const dry = vals.filter((v) => v.prob < 30);
      const southDry = dry.filter((v) => v.p.lat < 31.4).length >= vals.filter((v) => v.p.lat < 31.4).length * 0.7;
      const northDry = dry.filter((v) => v.p.lat > 32.4).length >= vals.filter((v) => v.p.lat > 32.4).length * 0.7;
      const bits = [`יורד גשם או צפוי בקרוב ב-${wet.length} מתוך ${vals.length} ערים.`];
      if (southDry) bits.push("בדרום ובנגב – יבש.");
      if (northDry) bits.push("בצפון – יבש.");
      out.blocks.push({ type: "text", text: bits.join(" ") });
    }
  } else {
    const score = (v: V) => want === "hot" ? v.t : want === "cold" ? -v.t : want === "wind" ? v.wind : -Math.abs(v.feel - 22) - v.prob / 10 - Math.max(0, v.wind - 15) / 5;
    const top = [...vals].sort((a, b) => score(b) - score(a)).slice(0, 3);
    const unit = (v: V) => want === "wind" ? ` (${r(v.wind)} קמ"ש)` : ` (${r(v.t)}°)`;
    const word = want === "hot" ? "הכי חם" : want === "cold" ? "הכי קר" : want === "wind" ? "הכי סוער" : "הכי נעים";
    out.blocks.push({ type: "headline", text: `${word}${when}: ${top[0]!.p.name}${unit(top[0]!)}.` });
    out.blocks.push({ type: "text", text: `אחריה: ${list(top.slice(1), unit)}. לפי התחזית לערים הגדולות.` });
  }
  out.blocks.push({ type: "followups", items: want === "rain" ? ["מתי יגיע אליי הגשם?", "צריך מטריה?"] : ["ומחר?", "איפה יורד גשם?"] });
  return out;
}

function shabbat(inp: LocalInput, p: Place, cell: Cell, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const times = inp.store.meta.shabbat ?? [];
  const city = [...times].sort((a, b) => distanceKm(a, p) - distanceKm(b, p))[0];
  out.ran.add("get_daily");
  const sat = (() => { const d = ilParts(now).date; const wd = new Date(`${d}T12:00:00Z`).getUTCDay(); return addDays(d, (6 - wd + 7) % 7); })();
  const fri = addDays(sat, -1);
  const day = cell.daily.find((d) => d.date === sat);
  const at = (date: string, h: number) => {
    const t = ilToDate(date, h);
    const x = cell.hourly[nearestHourIndex(cell.hourly, t)];
    return x && Math.abs(Date.parse(x.at) - t.getTime()) <= 2 * 3600_000 ? x : null;
  };
  const eve = at(fri, 20), noon = at(sat, 13), morning = at(sat, 9);
  if (hasWord(norm(inp.q), ["מוצאי שבת", "במוצאי", "מוצש", "מוצאי"]) && city) {
    const h = cell.hourly[nearestHourIndex(cell.hourly, new Date(Date.parse(city.out) + 3600_000))];
    if (h && Math.abs(Date.parse(h.at) - Date.parse(city.out)) < 4 * 3600_000) {
      out.ran.add("get_hourly");
      out.blocks.push({ type: "headline", text: `במוצאי שבת: ${r(h.t)}°, ${CODE_HE[h.code]}.` });
      out.blocks.push({ type: "text", text: `${p.name}. צאת השבת ב${city.city} ${hhmm(city.out)}. מורגש ${r(h.feel)}°${h.rainProb >= 30 ? `, סיכוי לגשם ${r(h.rainProb)}%` : ""}.` });
      out.actions.push({ type: "set_time", from: h.at });
      out.blocks.push({ type: "followups", items: ["ומה ביום ראשון?", "מה ללבוש?"] });
      return out;
    }
  }
  if (!day && !noon) { out.blocks.push({ type: "headline", text: "אין לי עדיין תחזית לשבת הקרובה." }); return out; }
  const rainy = (day?.rainProb ?? 0) >= 40;
  out.blocks.push({ type: "headline", text: `שבת: ${day ? range(day.min, day.max) : `${r(noon!.t)}°`}, ${rainy ? "ייתכן גשם" : "כנראה יבש"}.` });
  const bits: string[] = [];
  if (city) bits.push(`כניסת שבת ב${city.city} ${hhmm(city.in)}, יציאה ${hhmm(city.out)}.`);
  const parts = [eve && `ליל שבת ${r(eve.t)}°`, morning && `בבוקר ${r(morning.t)}°`, noon && `בצהריים ${r(noon.t)}°`].filter(Boolean);
  if (parts.length) bits.push(`${parts.join(", ")}.`);
  if (rainy && day) bits.push(`סיכוי לגשם עד ${r(day.rainProb)}%.`);
  const shul = [eve, morning].filter((x): x is Hour => !!x);
  if (shul.length) { const c = clothingFor(shul, inp.profile); bits.push(`לבית הכנסת: ${CLOTHING_LABEL[c.level]}.`); out.ran.add("get_clothing"); }
  out.blocks.push({ type: "text", text: `${p.name}. ${bits.join(" ")}` });
  out.blocks.push({ type: "day_cards", cell: cell.id, dates: [fri, sat].filter((d) => cell.daily.some((x) => x.date === d)) });
  out.actions.push({ type: "set_time", from: ilToDate(sat, 12).toISOString() });
  out.time = { from: ilToDate(fri, 16).toISOString(), to: ilToDate(sat, 19).toISOString() };
  out.blocks.push({ type: "followups", items: ["ובמוצאי שבת?", "איפה נעים יותר בשבת?"] });
  return out;
}

function week(inp: LocalInput, p: Place, cell: Cell, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const days = cell.daily.slice(0, 6);
  out.ran.add("get_daily");
  const tr = trends(days);
  const today = ilParts(now).date;
  const t0 = tr[0];
  let head: string;
  if (t0?.type === "warming") head = `התחממות ${dayPhrase(t0.date, now)}: מ-${r(t0.from)}° ל-${r(t0.to)}°.`;
  else if (t0?.type === "cooling") head = `התקררות ${dayPhrase(t0.date, now)}: מ-${r(t0.from)}° ל-${r(t0.to)}°.`;
  else if (t0?.type === "rain-coming") head = `גשם צפוי ${dayPhrase(t0.date, now)}.`;
  else {
    const lo = Math.min(...days.map((d) => d.min)), hi = Math.max(...days.map((d) => d.max));
    head = `שבוע יציב: ${range(lo, hi)}.`;
  }
  const rainyDays = days.filter((d) => d.rainProb >= 50).map((d) => hebDayName(d.date, today));
  // שאלה על גשם – הכותרת עונה על הגשם, לא על המגמה
  if (inp.intent === "rain") head = rainyDays.length ? `גשם צפוי: ${rainyDays.join(", ")}.` : "לא צפוי גשם משמעותי בימים הקרובים.";
  out.blocks.push({ type: "headline", text: head });
  out.blocks.push({ type: "text", text: `${p.name}. ${inp.intent === "rain" ? (rainyDays.length ? `סיכוי לגשם: ${days.filter((d) => d.rainProb >= 50).map((d) => `${hebDayName(d.date, today)} ${r(d.rainProb)}%`).join(", ")}.` : "") : rainyDays.length ? `ימים עם סיכוי טוב לגשם: ${rainyDays.join(", ")}.` : "בלי גשם משמעותי בימים הקרובים."}` });
  out.blocks.push({ type: "day_cards", cell: cell.id, dates: days.map((d) => d.date) });
  out.blocks.push({ type: "followups", items: ["איך יהיה בשבת?", "מה ללבוש מחר?"] });
  return out;
}

const GLOSSARY: [string[], string][] = [
  [["שרב", "חמסין"], "שרב הוא מצב של אוויר חם ויבש מהמדבר, בדרך כלל עם רוח מזרחית. הלחות יורדת מאוד, והחום מורגש חזק."],
  [["אובך"], "אובך הוא אבק שמרחף באוויר, בדרך כלל מהמדבר. הראות יורדת, וכדאי להפחית מאמץ בחוץ – במיוחד לרגישים."],
  [["מורגש", "מורגשת", "טמפרטורה מורגשת"], "הטמפרטורה המורגשת מביאה בחשבון רוח ולחות: רוח גורמת להרגיש קר יותר, ולחות בחום – חם יותר."],
  [["רוח מזרחית", "מזרחית"], "רוח מזרחית מגיעה מהמדבר: יבשה, ובחורף גם קרה בבוקר ובלילה."],
  [["לחות"], "לחות היא כמה אדי מים יש באוויר. לחות גבוהה בחום מקשה על הגוף להתקרר."],
];

function explain(inp: LocalInput, p: Place, cell: Cell, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const nq = norm(inp.q);
  const g = GLOSSARY.find(([ws]) => hasWord(nq, ws) && hasWord(nq, ["מה זה", "מהו", "מה ההבדל", "מה זאת", "תסביר", "הסבר", "מה הכוונה"]));
  if (g) {
    out.blocks.push({ type: "headline", text: g[1].split(":")[0]!.split(".")[0]! + "." });
    out.blocks.push({ type: "text", text: g[1] });
    out.blocks.push({ type: "followups", items: ["מה ללבוש היום?", "איך יהיה מחר?"] });
    return out;
  }
  const h = cell.hourly[nearestHourIndex(cell.hourly, now)]!;
  out.ran.add("get_now");
  const why: string[] = [];
  if (h.feel <= h.t - 2 && h.wind >= 15) why.push(`הרוח (${r(h.wind)} קמ"ש) מקררת: מורגש ${r(h.feel)}° למרות ${r(h.t)}°.`);
  if (h.rh < 35) why.push(`האוויר יבש (לחות ${r(h.rh)}%), אז החום לא נשמר והלילות קרים.`);
  if (h.feel >= h.t + 2 && h.rh >= 60) why.push(`הלחות (${r(h.rh)}%) מקשה על הגוף להתקרר: מורגש ${r(h.feel)}°.`);
  const month = Number(ilParts(now).date.slice(5, 7));
  if (hasWord(nq, ["שמש", "שמשי"]) && (month >= 11 || month <= 2)) why.push("בחורף השמש נמוכה, והקרינה שלה חלשה – היא מחממת פחות מבקיץ.");
  if (h.cloud >= 70 && !why.length) why.push("השמיים מעוננים, והעננים חוסמים את חום השמש.");
  if (!why.length) why.push(`עכשיו ${r(h.t)}°, מורגש ${r(h.feel)}°, רוח ${windWord(h.wind)} ולחות ${r(h.rh)}%.`);
  const hot = hasWord(nq, ["חם", "חמים"]);
  out.blocks.push({ type: "headline", text: hot ? `${r(h.t)}° ב${p.name}, מורגש ${r(h.feel)}°.` : h.feel <= h.t - 2 ? "בעיקר בגלל הרוח." : `${r(h.t)}° ב${p.name}, מורגש ${r(h.feel)}°.` });
  out.blocks.push({ type: "text", text: why.join(" ") });
  out.blocks.push({ type: "followups", items: ["מתי יתחמם?", "מה ללבוש?"] });
  return out;
}

function change(inp: LocalInput, p: Place, cell: Cell, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const nq = norm(inp.q);
  const td = cell.daily.find((d) => d.date === ilParts(now).date);
  out.ran.add("get_daily");
  if (hasWord(nq, ["אתמול", "מאתמול"]) && cell.derived.vsYesterday && cell.yesterday && td) {
    out.blocks.push({ type: "headline", text: `${cell.derived.vsYesterday.label}.` });
    out.blocks.push({ type: "text", text: `${p.name}: היום עד ${r(td.max)}°, אתמול עד ${r(cell.yesterday.max)}°.` });
  } else {
    out.blocks.push({ type: "headline", text: "עוד אין לי השוואה לתחזית הקודמת." });
    out.blocks.push({ type: "text", text: `${p.name}: ${cell.derived.vsYesterday ? `${cell.derived.vsYesterday.label}. ` : ""}${cell.derived.sentence}` });
  }
  out.blocks.push({ type: "followups", items: ["מה צפוי השבוע?", "איך יהיה מחר?"] });
  return out;
}

/** פעילויות שמתאימות גם לשבת (הליכה, ילדים בגינה). לשאר הפעילויות לא ממליצים על שבת */
const SHABBAT_OK = ["walk", "kids-out"];

/** "באיזה יום / מתי בשבוע הקרוב" – היום המתאים ביותר בטווח התחזית, ושעות נוחות בו */
function bestDay(inp: LocalInput, p: Place, cell: Cell, prof: (typeof ACTIVITY_PROFILES)[number] | typeof GENERAL_PROFILE, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const { date: today, hour } = ilParts(now);
  out.ran.add("get_daily");
  const isSat = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay() === 6;
  // היום – רק אם נשארו בו שעות אור
  let days = cell.daily.filter((d) => d.date > today || (d.date === today && hour < 16)).slice(0, 7);
  const closed = inp.store.meta.closed ?? [];
  const closedDay = (d: string) => isSat(d) || closed.some((c) => Date.parse(c.from) <= ilToDate(d, 12).getTime() && ilToDate(d, 12).getTime() < Date.parse(c.to));
  if (!SHABBAT_OK.includes(prof.id)) days = days.filter((d) => !closedDay(d.date));
  let note = "";
  if (isNextWeek(inp.q)) {
    const sunday = addDays(today, 7 - new Date(`${today}T12:00:00Z`).getUTCDay());
    const next = days.filter((d) => d.date >= sunday);
    const last = cell.daily.at(-1);
    if (next.length >= 2) days = next;
    else if (last) note = ` התחזית מגיעה רק עד ${hebDayName(last.date, today).replace(/^(?!היום|מחר|שבת)/, "יום ")}, אז בדקתי את הימים הקרובים.`;
  }
  if (beyondForecast(inp.q) && cell.daily.at(-1)) note = ` התחזית מגיעה רק עד ${hebDayName(cell.daily.at(-1)!.date, today).replace(/^(?!היום|מחר|שבת)/, "יום ")}, אז בדקתי עד אז.`;
  const sun = hasWord(norm(inp.q), ["שמש", "שמשי", "שמשית", "שמשיים", "בהיר", "בהירה", "שמיים בהירים", "אור טוב"]);
  const CLOUDY: Partial<Record<WeatherCode, number>> = { clear: 0, "partly-cloudy": 1, cloudy: 3, fog: 3, dust: 3 };
  const mid = (prof.minFeel + prof.maxFeel) / 2;
  const score = (d: (typeof days)[number]) => -Math.abs((d.feelMax + d.feelMin) / 2 + 3 - mid) - d.rainProb / 8 - Math.max(0, d.windMax - prof.maxWind) / 4 - (sun ? (CLOUDY[d.code] ?? 4) * 1.5 : 0);
  const ranked = [...days].sort((a, b) => score(b) - score(a));
  const best = ranked[0];
  if (!best) { out.blocks.push({ type: "headline", text: "אין לי תחזית לימים הקרובים." }); return out; }
  const second = ranked[1];
  const wet = best.rainProb >= 40;
  const sky = sun ? (best.code === "clear" ? "שמשי" : best.code === "partly-cloudy" ? "שמש ועננים" : "אבל מעונן") : "";
  out.blocks.push({ type: "headline", text: `הכי מתאים ${dayPhrase(best.date, now)}: ${range(best.min, best.max)}, ${wet ? "אבל ייתכן גשם" : sky || "יבש"}.` });
  // שעות נוחות ביום הנבחר – אם יש לו תחזית שעתית
  const bestEnd = activityEnd(best.date, p, prof.id, prof.id === "laundry" ? 17 : 19, closed);
  const hs = hoursIn(cell.hourly, ilToDate(best.date, prof.id === "laundry" ? 8 : 7).toISOString(), new Date(bestEnd - 3600_000).toISOString());
  // רוצים שמש – שעה מעוננת (מעל 60%) לא נחשבת נוחה
  const run = hs.length >= 3 ? goodRuns(judgeHours(hs, prof).map((v, i) => (sun && hs[i]!.cloud > 60 ? { ...v, ok: false } : v)))[0] : undefined;
  const bits = [`${p.name}, ל${prof.label}.`, run ? `הכי נוח בערך ${run.from}–${run.to}.` : `מורגש עד ${r(best.feelMax)}°.`];
  if (second && score(second) > score(best) - 1.5) bits.push(`גם ${dayPhrase(second.date, now)} סביר.`);
  if (run && closed.some((c) => ilParts(new Date(c.from)).date === best.date)) bits[1] = bits[1]!.replace(/.$/, " – לפני כניסת השבת.");
  bits.push("הערכה של מה בחוץ." + note);
  out.blocks.push({ type: "text", text: bits.join(" ") });
  out.blocks.push({ type: "day_cards", cell: cell.id, dates: days.map((d) => d.date) });
  out.time = { from: ilToDate(best.date, 7).toISOString(), to: new Date(bestEnd).toISOString() };
  out.actions.push({ type: "set_time", from: ilToDate(best.date, 12).toISOString() });
  out.blocks.push({ type: "followups", items: ["מה ללבוש באותו יום?", "צריך מטריה באותו יום?"] });
  return out;
}

/** "לצאת עכשיו או לחכות?" – השעות הקרובות: גשם ולבוש */
function goOut(inp: LocalInput, p: Place, cell: Cell, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const hs = hoursIn(cell.hourly, now.toISOString(), new Date(now.getTime() + 4 * 3600_000).toISOString());
  if (!hs.length) return nowAnswer(p, cell, out, now);
  out.ran.add("get_clothing");
  out.ran.add("get_rain_next");
  const wet = hs.map((h) => h.rain >= THRESHOLDS.rainMm && h.rainProb >= THRESHOLDS.rainProbForNext);
  const c = clothingFor(hs.slice(0, 3), inp.profile);
  const wear = `${CLOTHING_LABEL[c.level]}${c.items.includes("umbrella") ? " ומטריה" : ""}`;
  if (!wet[0] && !wet[1]) out.blocks.push({ type: "headline", text: `אפשר לצאת עכשיו – ${wear}.` });
  else {
    const dryAt = hs.findIndex((h, i) => i > 0 && !wet[i]);
    out.blocks.push({ type: "headline", text: dryAt > 0 ? `כדאי לחכות: הגשם צפוי להיחלש בערך ב-${hhmm(hs[dryAt]!.at)}.` : `גשם בשעות הקרובות – ${wear}.` });
  }
  const s = summarize(hs)!;
  out.blocks.push({ type: "text", text: `${p.name}: מורגש ${range(s.fMin, s.fMax)} בשעות הקרובות${s.pMax >= 30 ? `, סיכוי לגשם עד ${r(s.pMax)}%` : ", יבש"}.` });
  out.blocks.push({ type: "followups", items: ["ומתי אחזור?", "מה בערב?"] });
  return out;
}

/** רוח: עכשיו, שיא, ומתי נחלשת */
function wind(inp: LocalInput, p: Place, cell: Cell, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const hs = hoursIn(cell.hourly, now.toISOString(), new Date(now.getTime() + 24 * 3600_000).toISOString());
  if (!hs.length) return nowAnswer(p, cell, out, now);
  out.ran.add("get_hourly");
  const cur = hs[0]!;
  const peak = hs.reduce((a, h) => (h.wind > a.wind ? h : a), cur);
  const after = hs.find((h) => Date.parse(h.at) > Date.parse(peak.at) && h.wind < 20);
  if (peak.wind < 20) out.blocks.push({ type: "headline", text: `רוח חלשה: עד ${r(peak.wind)} קמ"ש.` });
  else out.blocks.push({ type: "headline", text: `רוח ${windWord(peak.wind)}, עד ${r(peak.wind)} קמ"ש בערך ב-${hhmm(peak.at)}.` });
  const bits = [`${p.name}: עכשיו ${r(cur.wind)} קמ"ש, ${dirWord(cur.windDir)}.`];
  if (after && peak.wind >= 20) bits.push(`צפויה להיחלש בערך ב-${hhmm(after.at)}.`);
  if (peak.wind >= 40) bits.push("כדאי לקבע חפצים במרפסת ולסגור תריסים.");
  out.blocks.push({ type: "text", text: bits.join(" ") });
  out.chart = { cell: cell.id, from: now.toISOString(), to: hs[hs.length - 1]!.at };
  out.blocks.push({ type: "followups", items: ["מה ללבוש?", "יהיה גשם?"] });
  return out;
}

/** שקיעה משוערת (נוסחת NOAA המקוצרת) – לתחום פעילות לשעות האור */
export function sunsetAt(date: string, lat: number, lon: number): Date {
  const n = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.UTC(Number(date.slice(0, 4)), 0, 0)) / 864e5);
  const g = (2 * Math.PI / 365) * (n - 1);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const la = (lat * Math.PI) / 180;
  const ha = (Math.acos(Math.cos((90.833 * Math.PI) / 180) / (Math.cos(la) * Math.cos(decl)) - Math.tan(la) * Math.tan(decl)) * 180) / Math.PI;
  return new Date(Date.parse(`${date}T00:00:00Z`) + (720 - 4 * (lon - ha) - eqt) * 60_000);
}

/** סוף שעות הפעילות ביום: שעת הסיום של הפרופיל, השקיעה (לפעילות באור יום), ושעה לפני כניסת שבת/חג */
function activityEnd(date: string, p: Place, profId: string, h1: number, closed: { from: string }[] | undefined): number {
  let end = ilToDate(date, h1).getTime();
  if (!["laundry", "sit-outside", "drive"].includes(profId)) end = Math.min(end, Math.ceil(sunsetAt(date, p.lat, p.lon).getTime() / 3600_000) * 3600_000);
  for (const c of closed ?? []) if (ilParts(new Date(c.from)).date === date) end = Math.min(end, Date.parse(c.from) - 3600_000);
  return end;
}

/** "מתי יהיה הכי קר/חם" – הבוקר הקר ביותר / הצהריים החמים ביותר בטווח התחזית */
function extremes(inp: LocalInput, p: Place, cell: Cell, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const { date: today, hour } = ilParts(now);
  const nq = norm(inp.q);
  out.ran.add("get_daily");
  const hot = hasWord(nq, ["הכי חם", "החם ביותר", "הכי חמה", "הכי חמים"]);
  // היום נחשב רק אם הקיצון עוד לפנינו (בוקר קר – לפני 06:00, צהריים חמים – לפני 14:00)
  const days = cell.daily.filter((d) => d.date > today || (d.date === today && hour < (hot ? 14 : 6))).slice(0, 7);
  if (!days.length) { out.blocks.push({ type: "headline", text: "אין לי תחזית לימים הקרובים." }); return out; }
  const last = days.at(-1)!;
  const upTo = `עד ${hebDayName(last.date, today).replace(/^(?!היום|מחר|שבת)/, "יום ")}`;
  const tail = beyondForecast(inp.q) ? ` התחזית מגיעה רק ${upTo}.` : ` נבדק ${upTo}.`;
  if (hot) {
    const d = days.reduce((a, b) => (b.max > a.max ? b : a));
    out.blocks.push({ type: "headline", text: `הכי חם ${dayPhrase(d.date, now)}: עד ${r(d.max)}°.` });
    out.blocks.push({ type: "text", text: `${p.name}. מורגש עד ${r(d.feelMax)}° בצהריים.${tail}` });
    out.actions.push({ type: "set_time", from: ilToDate(d.date, 13).toISOString() });
    out.time = { from: ilToDate(d.date, 7).toISOString(), to: ilToDate(d.date, 19).toISOString() };
  } else {
    const night = days.reduce((a, b) => (b.min < a.min ? b : a));
    const day = days.reduce((a, b) => (b.max < a.max ? b : a));
    out.blocks.push({ type: "headline", text: `הכי קר ${dayPhrase(night.date, now)} לפנות בוקר: עד ${r(night.min)}°.` });
    const dayBit = day.date === night.date ? "זה גם היום הקר ביותר" : `היום הקר ביותר – ${dayPhrase(day.date, now)}, עד ${r(day.max)}° בצהריים`;
    out.blocks.push({ type: "text", text: `${p.name}. מורגש עד ${r(night.feelMin)}°. ${dayBit}.${tail}` });
    out.actions.push({ type: "set_time", from: ilToDate(night.date, 5).toISOString() });
    out.time = { from: ilToDate(night.date, 5).toISOString(), to: ilToDate(night.date, 19).toISOString() };
  }
  out.blocks.push({ type: "day_cards", cell: cell.id, dates: days.map((d) => d.date) });
  out.blocks.push({ type: "followups", items: ["מה ללבוש באותו יום?", "יהיה גשם השבוע?"] });
  return out;
}

/** סקירת פרקי הגשם מעכשיו ועד סוף הטווח (ברירת מחדל: מחר בערב) – כל הפרקים וההפוגות ביניהם */
function rainOverview(inp: LocalInput, p: Place, cell: Cell, out: LocalOut): LocalOut {
  const now = inp.store.now;
  const nq = norm(inp.q);
  const today = ilParts(now).date, tomorrow = addDays(today, 1);
  const longWhen = inp.when?.to && Date.parse(inp.when.to) - Date.parse(inp.when.from) > 14 * 3600_000;
  const end = longWhen ? new Date(inp.when!.to!) : ilToDate(tomorrow, 22);
  const hs = hoursIn(cell.hourly, now.toISOString(), end.toISOString());
  out.ran.add("get_hourly");
  out.time = { from: now.toISOString(), to: end.toISOString() };
  if (!hs.length) { out.blocks.push({ type: "headline", text: "אין לי תחזית שעתית לזמן הזה." }); return out; }
  const at = (iso: string) => {
    if (Date.parse(iso) <= now.getTime() + 30 * 60_000) return "עכשיו";
    const d = ilParts(new Date(iso)).date;
    return d === today ? hhmm(iso) : `${d === tomorrow ? "מחר" : dayPhrase(d, now)} ${hhmm(iso)}`;
  };
  const endLabel = longWhen ? at(end.toISOString()) : "מחר בערב";
  const eps = rainEpisodes(hs);
  const asked = hasWord(nq, ["רצוף", "רציף", "ברציפות", "בלי הפוגה", "בלי הפוגות"]);
  let head: string;
  if (!eps.length) head = `לא צפוי גשם של ממש עד ${endLabel}.`;
  else if (eps.length === 1 && Date.parse(eps[0]!.from) <= now.getTime() + 3600_000 && Date.parse(eps[0]!.to) >= end.getTime() - 3600_000) head = `${asked ? "כן, " : ""}גשם כמעט רצוף עד ${endLabel}.`;
  else head = `${asked ? "לא רצוף: " : ""}${eps.length === 1 ? "פרק גשם אחד" : `${eps.length} פרקי גשם`} עד ${endLabel}${eps.length > 1 ? ", עם הפוגות ביניהם" : ""}.`;
  out.blocks.push({ type: "headline", text: head });
  // טווח: "עכשיו–08:00", "14:00–20:00", "מחר 06:00–11:00" – היום כתוב פעם אחת
  const span = (a: string, b: string) => `${at(a)}–${ilParts(new Date(a)).date === ilParts(new Date(b)).date ? hhmm(b) : at(b)}`;
  const parts: string[] = [];
  eps.forEach((e, i) => {
    const kind = e.mm >= 8 ? "גשם חזק" : e.mm >= 2 ? "גשם" : "גשם קל";
    parts.push(`${span(e.from, e.to)}: ${kind} (סיכוי עד ${r(e.maxProb)}%)`);
    const next = eps[i + 1];
    if (next) parts.push(`הפוגה ${span(e.to, next.from)}`);
  });
  const lastEnd = eps.at(-1)?.to;
  const tail = lastEnd && Date.parse(lastEnd) < end.getTime() - 3 * 3600_000 ? ` אחר כך כנראה יבש עד ${endLabel}.` : "";
  out.blocks.push({ type: "text", text: `${p.name}. ${parts.length ? parts.join("; ") + "." : ""}${tail} הערכה לפי התחזית השעתית – לא מדויק לדקות.`.replace("  ", " ") });
  out.chart = { cell: cell.id, from: now.toISOString(), to: end.toISOString() };
  out.blocks.push({ type: "followups", items: ["צריך מטריה מחר?", "מה ללבוש מחר?"] });
  return out;
}
