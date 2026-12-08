/**
 * מנוע זיהוי שינויים ואירועים – דטרמיניסטי (12א.5). אותו מנוע ישמש גם את ההתראות (12).
 *
 * שתי משפחות:
 *  - "changes": שינוי במה שצפוי – התקררות/התחממות בין ימים, ושינוי בתחזית שכבר פורסמה (בין ריצות):
 *    גשם שנוסף/בוטל, הוקדם/נדחה, מחר חם/קר יותר ממה שנאמר, שינוי בתחזית לשבת אחרי שנשלח מייל שבת.
 *  - "special": אירועי מזג אוויר שכדאי להתכונן אליהם – גשם משמעותי, שרב, קור, רוח חזקה, אובך, אזהרה רשמית.
 *
 * כל אירוע מקבל מזהה יציב (סוג + תא + תאריך יעד) – כך אותו אירוע לא נשלח פעמיים, גם אם יתגלה שוב בריצה הבאה.
 */
import { type Alert, addDays, type Cell, type Day, type Hour, hebDayName, hhmm, ilParts, ilToDate, rainEpisodes } from "@mabachutz/core";
import { MAIL_CONFIG } from "./config.js";

export type EventType =
  | "cooling" | "warming" | "forecast-warmer" | "forecast-colder"
  | "rain-added" | "rain-removed" | "rain-earlier" | "rain-later" | "shabbat-revision"
  | "rain-significant" | "heat" | "cold" | "wind" | "dust" | "official-alert";

export type WxEvent = {
  id: string;
  type: EventType;
  family: "changes" | "special";
  /** 3 = הכי חשוב */
  severity: 1 | 2 | 3;
  cell: string;
  /** תאריך היעד (שעון ישראל) */
  date: string;
  /** מתי מתחיל – אירוע שכבר התחיל/עבר לא נשלח באיחור */
  start: string;
  what: string;
  when: string;
  why: string;
  action: string;
  layer?: "rain" | "temperature" | undefined;
  /** אזהרה רשמית – הטקסט כלשונו */
  alert?: Alert | undefined;
};

const T = MAIL_CONFIG.thresholds;
const r = Math.round;
const wet = (d: Day) => d.rainProb >= T.rainFlip.wetProb && d.rainSum >= T.rainFlip.wetMm;
const dry = (d: Day) => d.rainProb < T.rainFlip.dryProb;
/** תחילת יום בשעון ישראל – כולל שעון קיץ */
const dayStart = (date: string, hour = 6) => ilToDate(date, hour).toISOString();

function inWhen(date: string, today: string): string {
  const n = hebDayName(date, today);
  return n === "היום" || n === "מחר" ? n : `ביום ${n}`;
}

/**
 * מועד אנושי לשעה מסוימת: 01:00 של שבת הוא "ליל שבת", לא "יום שבת".
 * לילה (00:00–04:59) מנוסח לפי הערב שלפניו: "הלילה" / "בליל שבת" / "בלילה שבין שני לשלישי".
 */
export function atWhen(iso: string, today: string): string {
  const { date, hour } = ilParts(new Date(iso));
  const t = hhmm(iso);
  // שישי מ-20:00 – ליל שבת בכל עונה (הכניסה תמיד לפני 20:00)
  if (hour >= 20 && hebDayName(date, "1970-01-01") === "שישי") return `בליל שבת מ-${t}`;
  if (hour >= 5) return `${inWhen(date, today)} מ-${t}`;
  const eve = addDays(date, -1);
  const name = (d: string) => hebDayName(d, "1970-01-01");
  if (eve === today) return `הלילה מ-${t}`;
  if (name(date) === "שבת") return `בליל שבת מ-${t}`;
  if (eve === addDays(today, 1)) return `מחר בלילה מ-${t}`;
  return `בלילה שבין ${name(eve)} ל${name(date)}, מ-${t}`;
}

/** אירועי מזג אוויר וינויים בין ימים – מהריצה הנוכחית בלבד */
export function weatherEvents(cell: Cell, now: Date): WxEvent[] {
  const today = ilParts(now).date;
  const days = cell.daily.filter((d) => d.date >= today).slice(0, T.horizonDays + 1);
  const base = days[0];
  if (!base) return [];
  const out: WxEvent[] = [];
  const ev = (e: Omit<WxEvent, "id" | "cell">, variant = "") => out.push({ ...e, id: `${e.type}:${cell.id}:${e.date}${variant}`, cell: cell.id });

  // התקררות / התחממות בין ימים (לעומת היום)
  for (const d of days.slice(1)) {
    const diff = d.max - base.max;
    if (diff <= -T.dayToDayDelta && !out.some((x) => x.type === "cooling")) {
      ev({ type: "cooling", family: "changes", severity: 2, date: d.date, start: dayStart(d.date),
        what: "התקררות משמעותית", when: inWhen(d.date, today),
        why: `המקסימום יורד מ-${r(base.max)}° ל-${r(d.max)}°`, action: d.max < 15 ? "כדאי להוציא מעיל" : "שכבה נוספת תעזור", layer: "temperature" });
    }
    if (diff >= T.dayToDayDelta && !out.some((x) => x.type === "warming")) {
      ev({ type: "warming", family: "changes", severity: 1, date: d.date, start: dayStart(d.date),
        what: "התחממות ניכרת", when: inWhen(d.date, today),
        why: `המקסימום עולה מ-${r(base.max)}° ל-${r(d.max)}°`, action: d.max >= 28 ? "לבוש קל ושתייה" : "אפשר להתלבש קל יותר", layer: "temperature" });
    }
  }

  // גשם משמעותי אחרי ימים יבשים
  const all = [...(cell.yesterday ? [{ rainSum: cell.yesterday.rainSum, rainProb: 0 } as Day] : []), ...days];
  const off = cell.yesterday ? 1 : 0;
  for (let i = 0; i < days.length; i++) {
    const d = days[i]!;
    if (!(d.rainProb >= T.rain.prob && d.rainSum >= T.rain.mm)) continue;
    const before = all.slice(Math.max(0, i + off - T.rain.dryDaysBefore), i + off);
    if (before.length < T.rain.dryDaysBefore || before.some((b) => b.rainSum >= 1)) continue;
    const eps = rainEpisodes(cell.hourly.filter((h) => ilParts(new Date(h.at)).date === d.date));
    const first = eps[0];
    ev({ type: "rain-significant", family: "special", severity: 3, date: d.date, start: first?.from ?? dayStart(d.date),
      what: "גשם משמעותי בדרך", when: first ? atWhen(first.from, today) : inWhen(d.date, today),
      why: `סיכוי ${r(d.rainProb)}%, כ-${r(d.rainSum)} מ"מ אחרי ימים יבשים`, action: "מטריה ומעיל עמיד למים; כביסה – להכניס מבעוד מועד", layer: "rain" });
    break;
  }

  // שרב / גל חום
  const hot = days.filter((d) => d.max >= T.heat.max);
  const extreme = days.find((d) => d.max >= T.heat.extremeMax);
  if (extreme || hot.length >= T.heat.days) {
    const d = extreme ?? hot[0]!;
    ev({ type: "heat", family: "special", severity: extreme ? 3 : 2, date: d.date, start: dayStart(d.date, 10),
      what: extreme ? "חום כבד" : "גל חום", when: inWhen(d.date, today),
      why: `עד ${r(Math.max(...days.map((x) => x.max)))}°${hot.length > 1 ? `, ${hot.length} ימים` : ""}`,
      action: "לשתות הרבה, להימנע משמש בצהריים, לא להשאיר אף אחד ברכב", layer: "temperature" });
  }

  // קור
  const cold = days.find((d) => d.min <= T.cold.min || d.feelMin <= T.cold.feelMin);
  if (cold) {
    ev({ type: "cold", family: "special", severity: cold.min <= 0 ? 3 : 2, date: cold.date, start: dayStart(cold.date, 5),
      what: cold.min <= 0 ? "קרה וקור חזק" : "לילה קר במיוחד", when: inWhen(cold.date, today),
      why: `מינימום ${r(cold.min)}°, מורגש עד ${r(cold.feelMin)}°`, action: "מעיל חם, כובע וכפפות לבוקר; לחמם את הבית מראש", layer: "temperature" });
  }

  // רוח חזקה
  const windy = days.find((d) => d.windMax >= T.wind);
  if (windy) {
    const peak = cell.hourly.filter((h) => ilParts(new Date(h.at)).date === windy.date).reduce<Hour | null>((a, h) => (!a || h.wind > a.wind ? h : a), null);
    ev({ type: "wind", family: "special", severity: windy.windMax >= 65 ? 3 : 2, date: windy.date, start: peak?.at ?? dayStart(windy.date),
      what: "רוחות חזקות", when: `${inWhen(windy.date, today)}${peak ? `, בעיקר סביב ${hhmm(peak.at)}` : ""}`,
      why: `משבים עד ${r(windy.windMax)} קמ"ש`, action: "לקשור חפצים במרפסת ולהיזהר מעצים" });
  }

  // אובך
  const dust = days.find((d) => d.code === "dust") ?? (cell.hourly.some((h) => h.code === "dust" && Date.parse(h.at) - now.getTime() < 36 * 3600_000 && Date.parse(h.at) > now.getTime() - 3600_000)
    ? days[0] : undefined);
  if (dust) {
    ev({ type: "dust", family: "special", severity: 2, date: dust.date, start: dayStart(dust.date),
      what: "אובך", when: inWhen(dust.date, today), why: "אבק באוויר", action: "רגישים ונשימה – להפחית שהייה בחוץ ולסגור חלונות" });
  }
  return out;
}

/** שינויים בתחזית שכבר פורסמה – הריצה הנוכחית מול הקודמת */
export function revisionEvents(cur: Cell, prev: Cell | null, now: Date): WxEvent[] {
  if (!prev) return [];
  const today = ilParts(now).date;
  const out: WxEvent[] = [];
  const ev = (e: Omit<WxEvent, "id" | "cell">, variant = "") => out.push({ ...e, id: `${e.type}:${cur.id}:${e.date}${variant}`, cell: cur.id });

  for (const date of [addDays(today, 1), addDays(today, 2)]) {
    const a = prev.daily.find((d) => d.date === date), b = cur.daily.find((d) => d.date === date);
    if (!a || !b) continue;
    const diff = b.max - a.max;
    if (Math.abs(diff) >= T.revisionDelta) {
      ev({ type: diff > 0 ? "forecast-warmer" : "forecast-colder", family: "changes", severity: 1, date, start: dayStart(date),
        what: diff > 0 ? "התחזית התחממה" : "התחזית התקררה", when: inWhen(date, today),
        why: `צפוי עכשיו ${r(b.max)}° במקום ${r(a.max)}°`, action: diff > 0 ? "אפשר להתלבש קל יותר ממה שתכננתם" : "כדאי שכבה נוספת", layer: "temperature" });
    }
    if (wet(a) && dry(b)) {
      ev({ type: "rain-removed", family: "changes", severity: 1, date, start: dayStart(date),
        what: "הגשם ירד מהתחזית", when: inWhen(date, today), why: `סיכוי לגשם ירד ל-${r(b.rainProb)}%`, action: "אפשר לתכנן בחוץ", layer: "rain" });
    } else if (dry(a) && wet(b)) {
      ev({ type: "rain-added", family: "changes", severity: 2, date, start: dayStart(date),
        what: "בכל זאת גשם", when: inWhen(date, today), why: `סיכוי ${r(b.rainProb)}%, כ-${r(b.rainSum)} מ"מ – בתחזית הקודמת היה יבש`, action: "מטריה", layer: "rain" });
    }
  }

  // הקדמה / דחייה של הגשם הקרוב (48 שעות)
  const horizon = now.getTime() + 48 * 3600_000;
  const firstWet = (c: Cell) => rainEpisodes(c.hourly.filter((h) => { const t = Date.parse(h.at); return t > now.getTime() && t < horizon; }))[0];
  const pa = firstWet(prev), pb = firstWet(cur);
  if (pa && pb) {
    const shift = (Date.parse(pb.from) - Date.parse(pa.from)) / 3600_000;
    if (Math.abs(shift) >= T.rainShiftHours) {
      const date = ilParts(new Date(pb.from)).date;
      ev({ type: shift < 0 ? "rain-earlier" : "rain-later", family: "changes", severity: shift < 0 ? 2 : 1, date, start: pb.from,
        what: shift < 0 ? "הגשם מקדים" : "הגשם נדחה", when: atWhen(pb.from, today),
        why: `בתחזית הקודמת: ${atWhen(pa.from, today)}`, action: shift < 0 ? "להקדים את היציאה או לקחת מטריה" : "יש עוד זמן לסדר בחוץ", layer: "rain" }, `:${hhmm(pb.from)}`);
    }
  }
  return out;
}

/** תקציר שבת שנשלח במייל – נשמר עם רשומת השליחה כדי לזהות שינוי בהמשך */
export type ShabbatBasis = { max: number; min: number; rainProb: number; rainSum: number };

export function shabbatRevision(cell: Cell, basis: ShabbatBasis, current: ShabbatBasis, shabbatDate: string, now: Date): WxEvent | null {
  const today = ilParts(now).date;
  const dMax = current.max - basis.max;
  const flipWet = basis.rainProb < T.rainFlip.dryProb && current.rainProb >= T.rainFlip.wetProb;
  const flipDry = basis.rainProb >= T.rainFlip.wetProb && current.rainProb < T.rainFlip.dryProb;
  if (Math.abs(dMax) < T.revisionDelta && !flipWet && !flipDry) return null;
  const why = flipWet ? `עכשיו צפוי גשם (סיכוי ${r(current.rainProb)}%)` : flipDry ? "הגשם ירד מהתחזית" : `צפוי ${r(current.max)}° במקום ${r(basis.max)}°`;
  return {
    id: `shabbat-revision:${cell.id}:${shabbatDate}`, type: "shabbat-revision", family: "changes", severity: flipWet ? 3 : 2, cell: cell.id,
    date: shabbatDate, start: dayStart(shabbatDate, 0), what: "עדכון לתחזית השבת", when: inWhen(shabbatDate, today) === "ביום שבת" ? "בשבת" : inWhen(shabbatDate, today),
    why, action: flipWet ? "מטריה ומעיל לבית הכנסת" : dMax < 0 ? "שכבה נוספת לשבת" : "אפשר לשבת קל יותר", layer: flipWet || flipDry ? "rain" : "temperature",
  };
}

/** אזהרות רשמיות בתוקף – כלשונן (כלל 7) */
export function alertEvents(alerts: Alert[], cell: string, now: Date): WxEvent[] {
  return alerts
    .filter((a) => !a.until || Date.parse(a.until) > now.getTime())
    .map((a) => ({
      id: `official-alert:${a.id}`, type: "official-alert" as const, family: "special" as const, severity: 3 as const, cell,
      date: ilParts(now).date, start: now.toISOString(), what: a.title, when: a.until ? `עד ${hhmm(a.until)}` : "", why: a.text, action: "", alert: a,
    }));
}

/** סדר חשיבות ואיחוד: אזהרות קודם, ואז לפי חומרה ותאריך. אירוע שכבר עבר – לא נשלח */
export function rankEvents(events: WxEvent[], now: Date): WxEvent[] {
  const seen = new Set<string>();
  return events
    .filter((e) => e.type === "official-alert" || Date.parse(e.start) > now.getTime() - 2 * 3600_000)
    .filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)))
    .sort((a, b) => (a.type === "official-alert" ? -1 : 0) - (b.type === "official-alert" ? -1 : 0) || b.severity - a.severity || a.start.localeCompare(b.start));
}
