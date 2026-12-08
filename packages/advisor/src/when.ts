import { addDays, ilParts, ilToDate } from "@mabachutz/core";
import { hasWord, norm } from "./hebrew.js";

export type When = { from: string; to?: string | undefined; label: string };

const HOUR_WORDS: [string, number][] = [
  ["אחת עשרה", 11], ["אחד עשרה", 11], ["שתים עשרה", 12], ["שתיים עשרה", 12],
  ["אחת", 1], ["שתיים", 2], ["שתים", 2], ["שלוש", 3], ["ארבע", 4], ["חמש", 5], ["שש", 6], ["שבע", 7], ["שמונה", 8], ["תשע", 9], ["עשר", 10],
];
const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const PARTS = [
  { words: ["בבוקר", "הבוקר", "לפני הצהריים"], from: 7, to: 11, label: "בבוקר" },
  { words: ["אחר הצהריים", "אחהצ"], from: 15, to: 18, label: "אחה\"צ" },
  { words: ["בצהריים", "הצהריים"], from: 11, to: 15, label: "בצהריים" },
  { words: ["בערב", "הערב"], from: 18, to: 22, label: "בערב" },
  { words: ["בלילה", "הלילה"], from: 21, to: 24, label: "בלילה" },
];

function hoursIn(q: string): { h: number; m: number; idx: number }[] {
  const out: { h: number; m: number; idx: number }[] = [];
  for (const mm of q.matchAll(/(?:^|\s)(?:ב|עד|מ|ל|בשעה|שעה)\s?(\d{1,2})(?:\s(\d{2}))?(?=\s|$)/g)) {
    const h = Number(mm[1]);
    if (h <= 24) out.push({ h, m: Number(mm[2] ?? 0), idx: mm.index ?? 0 });
  }
  for (const [w, h] of HOUR_WORDS) {
    const re = new RegExp(`(?:^|\\s)(?:ב|עד|מ|ל|בשעה\\s|שעה\\s)${norm(w)}(\\sוחצי)?(?=\\s|$)`, "g");
    for (const mm of q.matchAll(re)) {
      if (out.some((o) => Math.abs(o.idx - (mm.index ?? 0)) < 3)) continue;
      out.push({ h, m: mm[1] ? 30 : 0, idx: mm.index ?? 0 });
    }
  }
  return out.sort((a, b) => a.idx - b.idx);
}

/**
 * מבין ביטויי זמן בעברית (spec 9.2): היום/מחר/מחרתיים/ימי השבוע/שבת, חלקי יום, שעות וטווחים.
 * ctx – הזמן שבהקשר (לשאלות המשך כמו "ואם אני חוזרת בשש?").
 */
export function parseWhen(question: string, now: Date, ctx: When | null): When | null {
  const q = norm(question);
  const today = ilParts(now).date;
  let date: string | null = null, dayLabel = "";
  if (hasWord(q, ["מחרתיים"])) { date = addDays(today, 2); dayLabel = "מחרתיים"; }
  else if (hasWord(q, ["מחר"])) { date = addDays(today, 1); dayLabel = "מחר"; }
  else if (hasWord(q, ["היום", "הערב", "הלילה", "הבוקר", "עכשיו", "כרגע"])) { date = today; dayLabel = "היום"; }
  else {
    const wd = new Date(`${today}T12:00:00Z`).getUTCDay();
    for (let i = 0; i < 7; i++) {
      const d = DAYS[i]!;
      if (q.includes(`ביומ ${d}`) || q.includes(`יומ ${d}`) || (i >= 2 && i <= 5 && hasWord(q, [`ב${d}`])) || (i === 6 && hasWord(q, ["שבת"]))) {
        date = addDays(today, (i - wd + 7) % 7); dayLabel = i === 6 ? "בשבת" : `ביום ${d}`;
        break;
      }
    }
  }
  if (hasWord(q, ["עכשיו", "כרגע"])) return { from: now.toISOString(), label: "עכשיו" };

  const morning = hasWord(q, ["בבוקר", "הבוקר"]);
  const hrs = hoursIn(q).map((x) => ({ ...x, h: !morning && x.h >= 1 && x.h <= 6 ? x.h + 12 : x.h }));
  const baseDate = date ?? (ctx ? ilParts(new Date(ctx.from)).date : today);
  const fmt = (h: number, m: number) => `${String(h % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

  if (hrs.length >= 2) {
    const a = hrs[0]!, b = hrs[1]!;
    const bh = b.h <= a.h ? b.h + 12 : b.h;
    return { from: ilToDate(baseDate, a.h, a.m).toISOString(), to: ilToDate(baseDate, Math.min(bh, 23), b.m).toISOString(), label: `${dayLabel} ${fmt(a.h, a.m)}–${fmt(bh, b.m)}`.trim() };
  }
  if (hrs.length === 1) {
    const a = hrs[0]!;
    const back = hasWord(q, ["חוזר", "חוזרת", "חוזרים", "חוזרות", "עד", "נגמר", "מסיים", "מסיימת"]);
    if (back && ctx) {
      const from = new Date(ctx.from);
      const to = ilToDate(ilParts(from).date, a.h, a.m);
      if (to > from) return { from: ctx.from, to: to.toISOString(), label: `${fmt(ilParts(from).hour, ilParts(from).minute)}–${fmt(a.h, a.m)}` };
    }
    const from = ilToDate(baseDate, a.h, a.m);
    if (hasWord(q, ["יוצא", "יוצאת", "יוצאים", "יוצאות"]))
      return { from: from.toISOString(), to: new Date(from.getTime() + 4 * 3600_000).toISOString(), label: `${dayLabel} מ-${fmt(a.h, a.m)}`.trim() };
    return { from: from.toISOString(), label: `${dayLabel} ב-${fmt(a.h, a.m)}`.trim() };
  }
  const part = PARTS.find((p) => hasWord(q, p.words));
  if (part) {
    return { from: ilToDate(baseDate, part.from).toISOString(), to: ilToDate(baseDate, Math.min(part.to, 23)).toISOString(), label: `${dayLabel === "היום" ? "" : dayLabel} ${part.label}`.trim() };
  }
  if (date) {
    if (date === today) {
      const h = ilParts(now).hour;
      return { from: now.toISOString(), to: ilToDate(today, Math.max(h + 1, 20)).toISOString(), label: "היום" };
    }
    return { from: ilToDate(date, 7).toISOString(), to: ilToDate(date, 20).toISOString(), label: dayLabel };
  }
  return null;
}

/** "שבוע הבא" / "בשבוע הקרוב" / "בימים הקרובים" – שאלה על כמה ימים, לא על טווח שעות */
export function isWeekSpan(q: string): boolean {
  return hasWord(norm(q), ["שבוע הבא", "בשבוע הבא", "לשבוע הבא", "השבוע", "בשבוע הקרוב", "השבוע הקרוב", "בימים הקרובים", "הימים הקרובים", "בהמשך השבוע", "שבוע", "שבועיים", "חודש", "בחודש הקרוב"]);
}
/** טווח שמעבר לתחזית (7 ימים) – "שבועיים", "חודש" */
export function beyondForecast(q: string): boolean {
  return hasWord(norm(q), ["שבועיים", "חודש", "בחודש הקרוב"]);
}
/** "שבוע הבא" במובן המדויק – מיום ראשון הבא */
export function isNextWeek(q: string): boolean {
  return hasWord(norm(q), ["שבוע הבא", "בשבוע הבא", "לשבוע הבא"]);
}
