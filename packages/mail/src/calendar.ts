/**
 * שבת וחג לשירות המיילים – מעל לוגיקת הזמנים הקיימת ב-core (סעיף 13): אותם חלונות סגירה בדיוק.
 * כאן רק תוספות: שם החג, זמני כניסה/יציאה לעיר הקרובה, וחלון השבת/חג הבא.
 */
import { flags, HDate, HebrewCalendar } from "@hebcal/core";
import { addDays, type ClosedWindow, closedWindows, distanceKm, ilParts, isClosed, nextShabbatTimes } from "@mabachutz/core";

export { isClosed };

/** חלונות הסגירה בטווח – מאותה פונקציה שהאתר והצינור משתמשים בה */
export function windowsAround(now: Date, daysAhead = 10): ClosedWindow[] {
  return closedWindows(new Date(now.getTime() - 3 * 86400_000), new Date(now.getTime() + daysAhead * 86400_000));
}

/** האם רגע נתון סגור – לפי החלונות שחושבו מ-hebcal (ובנוסף, אם יש, לפי meta.closed) */
export function closedAt(at: Date, extra: ClosedWindow[] = []): ClosedWindow | null {
  return isClosed(at, extra) ?? isClosed(at, windowsAround(at, 2));
}

/** החלון הבא שמתחיל אחרי now (או זה שכבר פתוח) */
export function nextWindow(now: Date): ClosedWindow | null {
  return windowsAround(now).find((w) => Date.parse(w.to) > now.getTime()) ?? null;
}

const noNikud = (s: string) => s.replace(/[֑-ׇ]/g, "");

/** שמות החגים (יום טוב) שבתוך חלון – בעברית, בלי ניקוד */
export function chagNames(w: ClosedWindow): string[] {
  const start = new Date(Date.parse(w.from) + 6 * 3600_000), end = new Date(Date.parse(w.to));
  const evs = HebrewCalendar.calendar({ start, end, il: true, noModern: true, noMinorFast: true, noRoshChodesh: true, noSpecialShabbat: true });
  const names: string[] = [];
  for (const e of evs) {
    if (!(e.getFlags() & flags.CHAG)) continue;
    const n = noNikud(e.render("he")).replace(/\s*\(.*\)$/, "").replace(/\s+[א-ת]׳$/, "").trim();
    const base = n.replace(/\s+(יום\s+)?[אב]['׳]?$/, "").trim();
    if (!names.includes(base)) names.push(base);
  }
  return names;
}

/** האם החלון כולל שבת (מוצאי יום שבת בתוכו) */
export function hasShabbat(w: ClosedWindow): boolean {
  for (let t = Date.parse(w.from); t < Date.parse(w.to); t += 3600_000) {
    if (new HDate(new Date(t)).getDay() === 6 && ilParts(new Date(t)).hour >= 10) return true;
  }
  return false;
}

/** תיאור החלון לכותרות: "שבת" / "ראש השנה" / "שבת וסוכות" */
export function windowLabel(w: ClosedWindow): { kind: "shabbat" | "chag"; label: string; chag: string | null } {
  const chag = chagNames(w)[0] ?? null;
  if (!chag) return { kind: "shabbat", label: "שבת", chag: null };
  return { kind: "chag", label: hasShabbat(w) ? `שבת ו${chag}` : chag, chag };
}

/** זמני כניסה ויציאה בעיר המייצגת הקרובה למקום (מחושבים מקומית ב-hebcal, כמו כרטיס השבת באתר) */
export function timesNear(at: { lat: number; lon: number }, now: Date): { city: string; in: string; out: string } | null {
  const all = nextShabbatTimes(now);
  if (all.length === 0) return null;
  const best = all.reduce((a, b) => (distanceKm(at, a) <= distanceKm(at, b) ? a : b));
  return { city: best.city, in: best.in, out: best.out };
}

/** תאריכי הימים (שעון ישראל) שהחלון נוגע בהם */
export function windowDates(w: ClosedWindow): string[] {
  const first = ilParts(new Date(w.from)).date, last = ilParts(new Date(w.to)).date;
  const out: string[] = [];
  for (let d = first; d <= last && out.length < 5; d = addDays(d, 1)) out.push(d);
  return out;
}
