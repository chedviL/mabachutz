/**
 * תרחישי הדגמה – אותו תוכן לכל שלושת הכיוונים.
 * הכל נגזר מ-model.ts בכללים דטרמיניסטיים (כמו במוצר: הכללים מחשבים, הניסוח רק מלביש).
 * המשפטים כאן הם תוכן הדגמה ולא טקסטי ממשק.
 */
import { type Code, type Ctx, cloudAt, codeOf, feelOf, rainAt, tAt, windAt } from "./model";
import { NOW_HOUR, type PlaceSel, type Season, type Tod, type Wx } from "./state";
import { t as T } from "./texts";

export type Kind = "forecast" | "observation" | "estimate";
export type HourRow = { off: number; a: number; h: number; label: string; t: number; feel: number; rain: number; rainProb: number; cloud: number; wind: number; code: Code };
export type DayRow = { d: number; label: string; code: Code; min: number; max: number; rainProb: number; shabbat?: string };
export type Scenario = {
  ctx: Ctx; place: PlaceSel; updated: string;
  now: HourRow; hours: HourRow[]; next24: HourRow[]; days: DayRow[];
  sentence: string; wear: { title: string; detail: string };
  vsYesterday: { text: string; note: string }; nextRain: string;
  window: { from: number; to: number; label: string; feel: [number, number] };
  greeting: string; suggestions: string[];
  short: { q: string; a: string; kind: Kind; actions: string[]; followUps: string[] };
  rich: { q: string; headline: string; detail: string; viz: "rain" | "comfort"; range: [number, number]; actions: string[]; followUps: string[] };
  marks: { q: string; a: string; area: { lat: number; lon: number; name: string; t: number }; compare: { p: PlaceSel; t: number; feel: number; rainProb: number }[] };
  shabbatOff: number; shabbatLabel: string;
};

export type LabPlace = PlaceSel & { id: string; tier: 1 | 2 | 3 };
export const PLACES: LabPlace[] = [
  { id: "jerusalem", name: "ירושלים", lat: 31.778, lon: 35.225, tier: 1 },
  { id: "tel-aviv", name: "תל אביב", lat: 32.08, lon: 34.78, tier: 1 },
  { id: "haifa", name: "חיפה", lat: 32.794, lon: 34.99, tier: 1 },
  { id: "beer-sheva", name: "באר שבע", lat: 31.252, lon: 34.791, tier: 1 },
  { id: "eilat", name: "אילת", lat: 29.557, lon: 34.952, tier: 1 },
  { id: "tiberias", name: "טבריה", lat: 32.795, lon: 35.53, tier: 1 },
  { id: "mitzpe-ramon", name: "מצפה רמון", lat: 30.61, lon: 34.8, tier: 1 },
  { id: "kiryat-shmona", name: "קרית שמונה", lat: 33.207, lon: 35.57, tier: 1 },
  { id: "ein-bokek", name: "עין בוקק", lat: 31.2, lon: 35.36, tier: 2 },
  { id: "safed", name: "צפת", lat: 32.965, lon: 35.496, tier: 2 },
  { id: "ashdod", name: "אשדוד", lat: 31.8, lon: 34.65, tier: 2 },
  { id: "netanya", name: "נתניה", lat: 32.33, lon: 34.86, tier: 2 },
  { id: "afula", name: "עפולה", lat: 32.61, lon: 35.29, tier: 2 },
  { id: "dimona", name: "דימונה", lat: 31.07, lon: 35.03, tier: 2 },
  { id: "katzrin", name: "קצרין", lat: 32.99, lon: 35.69, tier: 2 },
  { id: "arad", name: "ערד", lat: 31.26, lon: 35.21, tier: 2 },
  { id: "bnei-brak", name: "בני ברק", lat: 32.084, lon: 34.834, tier: 3 },
  { id: "beit-shemesh", name: "בית שמש", lat: 31.747, lon: 34.988, tier: 3 },
  { id: "modiin-illit", name: "מודיעין עילית", lat: 31.93, lon: 35.04, tier: 3 },
  { id: "elad", name: "אלעד", lat: 32.05, lon: 34.95, tier: 3 },
  { id: "ashkelon", name: "אשקלון", lat: 31.67, lon: 34.57, tier: 3 },
  { id: "nahariya", name: "נהריה", lat: 33.005, lon: 35.095, tier: 3 },
  { id: "karmiel", name: "כרמיאל", lat: 32.92, lon: 35.3, tier: 3 },
];

/** "היום" במעבדה הוא יום רביעי – כך כניסת שבת נכנסת לטווח ציר הזמן */
const TODAY_WD = 3;
const SHABBAT_IN: Record<Season, number> = { winter: 16.2, spring: 18.9, summer: 19.3, autumn: 17.4 };

export const pad = (n: number) => String(n).padStart(2, "0");
export const hhmm = (h: number) => { const x = ((h % 24) + 24) % 24; const m = Math.round((x % 1) * 60 / 15) * 15; return `${pad(Math.floor(x) + (m === 60 ? 1 : 0))}:${pad(m === 60 ? 0 : m)}`; };
export const dayLabel = (d: number) => (d === 0 ? T.ui.today : d === 1 ? T.ui.tomorrow : d === -1 ? T.ui.yesterday : T.days[(TODAY_WD + d + 70) % 7]!);
export const round = (x: number) => Math.round(x);
const rainProbOf = (r: number) => (r >= 0.12 ? Math.min(95, Math.round(45 + r * 18)) : r > 0.02 ? 25 : 5);
const intensity = (r: number) => (r >= 2 ? T.ui.rainWord[3] : r >= 0.6 ? T.ui.rainWord[2] : T.ui.rainWord[1]);

export function wearFor(feelMin: number, rainy: boolean): { title: string; detail: string } {
  const base =
    feelMin < 8 ? ["מעיל חם", "צעיף וכפפות לשעות הערב"] :
    feelMin < 13 ? ["מעיל", "שכבה חמה מתחת – מתקרר אחר הצהריים"] :
    feelMin < 17 ? ["סוודר או ז׳קט קל", "בבוקר ובערב קריר יותר"] :
    feelMin < 22 ? ["שרוול ארוך דק", "נעים לרוב היום"] :
    feelMin < 27 ? ["בגדים קלים", "כובע לשעות הצהריים"] :
    ["בגדים קלים ומים", "להימנע משמש ישירה בצהריים"];
  return { title: rainy ? `${base[0]} ומטריה` : base[0]!, detail: base[1]! };
}

export function build(wx: Wx, season: Season, tod: Tod, place: PlaceSel): Scenario {
  const nowH = NOW_HOUR[tod];
  const ctx: Ctx = { wx, season, nowH };
  const row = (off: number): HourRow => {
    const a = nowH + off, h = ((a % 24) + 24) % 24;
    const t = tAt(ctx, place.lat, place.lon, a), rain = rainAt(ctx, place.lat, place.lon, a);
    const cloud = cloudAt(ctx, place.lat, place.lon, a), wind = windAt(ctx, a);
    return { off, a, h, label: `${pad(h)}:00`, t, feel: feelOf(t, wind), rain, rainProb: rainProbOf(rain), cloud, wind, code: codeOf(ctx, t, rain, cloud, h) };
  };
  const hours: HourRow[] = [];
  for (let off = -24 - nowH; off <= 7 * 24 - nowH; off++) hours.push(row(off));
  const at = (off: number) => hours.find((r) => r.off === off) ?? row(off);
  const now = at(0);
  const next24 = hours.filter((r) => r.off >= 0 && r.off < 24);

  // ימים
  const days: DayRow[] = [];
  for (let d = 0; d < 7; d++) {
    const hs = hours.filter((r) => r.a >= d * 24 && r.a < d * 24 + 24);
    const day = hs.filter((r) => r.h >= 7 && r.h <= 18);
    const maxR = Math.max(...hs.map((r) => r.rain));
    const mid = day[Math.floor(day.length / 2)] ?? hs[12]!;
    const wd = (TODAY_WD + d) % 7;
    days.push({
      d, label: dayLabel(d),
      code: maxR >= 0.12 ? codeOf(ctx, mid.t, maxR, 0.9, 12) : codeOf(ctx, Math.max(...hs.map((r) => r.t)), 0, mid.cloud, 12),
      min: round(Math.min(...hs.map((r) => r.t))), max: round(Math.max(...hs.map((r) => r.t))),
      rainProb: rainProbOf(maxR),
      ...(wd === 5 ? { shabbat: `${T.ui.shabbatIn} ${hhmm(SHABBAT_IN[season])}` } : {}),
    });
  }
  const shabbatOff = 2 * 24 + SHABBAT_IN[season] - nowH;

  // מתי נגמר הגשם / מתי מתחיל
  let rainEnd: number | null = null;
  if (now.rain >= 0.12) for (let x = 0; x < 30; x += 0.25) if (rainAt(ctx, place.lat, place.lon, nowH + x) < 0.1) { rainEnd = x; break; }
  const nextStart = hours.find((r) => r.off > (rainEnd ?? 0) + 1 && r.rain >= 0.12);
  const nextRain = now.rain >= 0.12
    ? `${T.ui.now} · נחלש ב-${hhmm(nowH + (rainEnd ?? 0))}`
    : nextStart ? `${dayLabel(Math.floor(nextStart.a / 24))} ${nextStart.label}` : "לא צפוי השבוע";

  // החלון הנעים – 3 שעות, היום עד 21:00 (בלילה – מחר)
  const startA = nowH >= 19 ? 24 + 7 : nowH;
  const endA = nowH >= 19 ? 24 + 21 : 21;
  let best = { a: startA, s: -1e9 };
  for (let a = startA; a + 3 <= endA; a++) {
    const rs = [0, 1, 2].map((k) => at(a + k - nowH));
    const s = rs.reduce((acc, r) => acc - Math.abs(r.feel - 21) - r.rain * 8, 0);
    if (s > best.s) best = { a, s };
  }
  const wRows = [0, 1, 2].map((k) => at(best.a + k - nowH));
  const window = {
    from: best.a - nowH, to: best.a + 3 - nowH,
    label: `${hhmm(best.a)}–${hhmm(best.a + 3)}`,
    feel: [round(Math.min(...wRows.map((r) => r.feel))), round(Math.max(...wRows.map((r) => r.feel)))] as [number, number],
  };

  const feelMin = Math.min(...next24.slice(0, 10).map((r) => r.feel));
  const rainy = next24.slice(0, 10).some((r) => r.rainProb >= 50);
  const wear = wearFor(feelMin, rainy);

  const todayMax = Math.max(...hours.filter((r) => r.a >= 0 && r.a < 24).map((r) => r.t));
  const yMax = Math.max(...hours.filter((r) => r.a >= -24 && r.a < 0).map((r) => r.t));
  const diff = round(todayMax - yMax);
  const vsYesterday = {
    text: diff <= -1 ? `קר ב-${-diff}° מאתמול` : diff >= 1 ? `חם ב-${diff}° מאתמול` : "דומה לאתמול",
    note: "אתמול: מדידה · היום: תחזית",
  };

  const night = nowH >= 20;
  const minTonight = round(Math.min(...next24.map((r) => r.t)));
  const maxToday = round(Math.max(...next24.slice(0, 12).map((r) => r.t)));
  const sentence = {
    rain: `גשום וקריר. הגשם נחלש ${rainEnd != null ? `בסביבות ${hhmm(nowH + rainEnd)}` : "בהמשך"} ומתבהר.`,
    cloudy: "מעונן חלקית ונעים. ייתכן טפטוף קל מחר בערב.",
    sunny: night ? "לילה בהיר ושקט. מחר שוב שמש מלאה." : "בהיר ונעים, שמש מלאה לאורך היום.",
    cold: `קר ויבש. בלילה יורד עד ${minTonight}°.`,
    hot: night ? "לילה חם. מחר שוב חם מאוד בצהריים." : `חם ויבש. בצהריים מגיע ל-${maxToday}°.`,
    dust: "אובך כבד ואוויר יבש. עדיף להפחית מאמץ בחוץ.",
  }[wx];

  const greeting = night && wx !== "rain"
    ? "ערב טוב. רוצים לדעת איך יהיה מחר בבוקר?"
    : { rain: "גשום היום. רוצים לדעת מתי זה נגמר?", cloudy: "מעונן ונעים. רוצים לדעת מה ללבוש?", sunny: "יום בהיר. רוצים לתכנן יציאה?", cold: "קר היום. רוצים לדעת מה ללבוש?", hot: "חם היום. מתי הכי נעים לצאת?", dust: "יש אובך היום. כדאי לבדוק לפני שיוצאים." }[wx];
  const sugg = {
    rain: ["מתי יפסיק הגשם?", "צריך מטריה?", "איך יהיה בשבת?"],
    cold: ["מה ללבוש היום?", "כמה קר יהיה בלילה?", "איך יהיה בשבת?"],
    hot: ["מתי הכי נעים לצאת?", "איפה הכי חם בארץ?", "איך יהיה בשבת?"],
    dust: ["מתי האובך יתפזר?", "אפשר לטייל היום?", "איך יהיה מחר?"],
    sunny: ["מה ללבוש היום?", "מתי הכי נעים לצאת?", "איך יהיה בשבת?"],
    cloudy: ["מה ללבוש היום?", "יהיה גשם?", "איך יהיה בשבת?"],
  }[wx];
  const suggestions = nowH >= 17 && wx !== "rain" ? ["איך יהיה מחר בבוקר?", ...sugg.slice(1)] : sugg;

  const short = wx === "rain" || rainy
    ? { q: "צריך מטריה היום?", a: `כן. יורד גשם ${intensity(now.rain || 0.5)} ${rainEnd != null ? `עד ${hhmm(nowH + rainEnd)} בערך` : "לסירוגין"}, ואחר כך מתבהר. ${wear.title.replace(" ומטריה", "")} ומטריה.`, kind: "forecast" as Kind, actions: [T.layers.rain], followUps: ["ומה מחר בבוקר?", "איפה כבר לא יורד?"] }
    : { q: "מה ללבוש עכשיו?", a: `${wear.title}. עכשיו ${round(now.t)}°, ומורגש ${round(now.feel)}° – ${wear.detail}.`, kind: "forecast" as Kind, actions: [], followUps: ["ומה בערב?", "ומה להלביש את הילדים?"] };

  const rich = wx === "rain" && rainEnd != null
    ? {
        q: "מתי יפסיק הגשם?", headline: `בסביבות ${hhmm(nowH + rainEnd)}`,
        detail: `הגשם נחלש בהדרגה במהלך אחר הצהריים. אחרי ${hhmm(nowH + rainEnd)} צפוי יבש${nextStart ? ` עד ${dayLabel(Math.floor(nextStart.a / 24))} ב-${nextStart.label}` : ""}.`,
        viz: "rain" as const, range: [0, Math.ceil(rainEnd) + 1] as [number, number],
        actions: [T.layers.rain, `ניגון עד ${hhmm(nowH + rainEnd + 1)}`], followUps: ["ומה מחר בבוקר?", "ובבית שמש?"],
      }
    : {
        q: night ? "מתי הכי נעים לצאת מחר?" : "מתי הכי נעים לצאת היום?", headline: `⁦${window.label}⁩`, // בידוד LTR – טווח שעות לא מתהפך
        detail: `מורגש ${window.feel[0]}°–${window.feel[1]}°${wRows.every((r) => r.rain < 0.1) ? ", בלי גשם" : ""}. ${wx === "hot" ? "אחר כך חם מדי לפעילות בחוץ." : wx === "dust" ? "גם אז – עדיף פעילות קלה." : "זה החלון הנוח ביותר."}`,
        viz: "comfort" as const, range: [window.from, window.to] as [number, number],
        actions: [`ציר הזמן: ${hhmm(nowH + window.from)}`], followUps: ["ומה עם הילדים?", "ומחר?"],
      };

  // סימון והדגשה – החם / הקר ביותר בצהרי היום, והשוואה בין שני מקומות
  const warm = wx === "hot" || wx === "sunny" || wx === "dust" || season === "summer";
  const noonA = night ? 24 + 13 : 13;
  const scored = PLACES.map((p) => ({ p, t: tAt(ctx, p.lat, p.lon, noonA) })).sort((x, y) => (warm ? y.t - x.t : x.t - y.t));
  const pick = scored[0]!;
  const cmp = [PLACES[0]!, PLACES.find((p) => p.id === "beit-shemesh")!].map((p) => {
    const a = nowH, tt = tAt(ctx, p.lat, p.lon, a), w = windAt(ctx, a);
    return { p, t: round(tt), feel: round(feelOf(tt, w)), rainProb: rainProbOf(rainAt(ctx, p.lat, p.lon, a)) };
  });
  const marks = {
    q: warm ? `איפה הכי חם ${night ? "מחר" : "היום"}?` : `איפה הכי קר ${night ? "מחר" : "היום"}?`,
    a: `הכי ${warm ? "חם" : "קר"} ב${pick.p.name} – ${round(pick.t)}° בצהריים. מסומן במפה, לצד ההשוואה שביקשתם.`,
    area: { lat: pick.p.lat, lon: pick.p.lon, name: pick.p.name, t: round(pick.t) },
    compare: cmp,
  };

  return {
    ctx, place, updated: `${pad((nowH + 23) % 24)}:20`, now, hours, next24, days, sentence, wear, vsYesterday, nextRain, window,
    greeting, suggestions, short, rich, marks, shabbatOff, shabbatLabel: `${T.ui.shabbatIn} ${hhmm(SHABBAT_IN[season])}`,
  };
}
