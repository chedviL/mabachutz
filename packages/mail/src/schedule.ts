/**
 * מתי כל סדרה "בשלה" לשליחה – פונקציה טהורה של (העדפות, עכשיו, חלונות שבת/חג).
 * כל הזמנים בשעון ישראל דרך core/time (כולל מעבר שעון קיץ/חורף).
 *
 * כללים (12א.2, 12א.7, 13):
 *  - מועד שנופל בשבת/חג – לא נשלח בזמנו. סיכום שבועי ומייל לקראת שבת/חג עוברים לאחרי היציאה, רק אם עדיין רלוונטיים;
 *    תחזית יומית שנפלה בשבת – פשוט לא נשלחת (לא שולחים באיחור דבר שכבר לא רלוונטי).
 *  - לכל מועד יש "חלון חסד": אם הריצה התעכבה מעבר לו – מדלגים.
 *  - לקראת שבת/חג – לעולם לא אחרי (כניסה − שעתיים).
 */
import { addDays, type ClosedWindow, ilParts, ilToDate, isClosed } from "@mabachutz/core";
import { hasShabbat, windowLabel } from "./calendar.js";
import { MAIL_CONFIG } from "./config.js";
import type { MailPrefs } from "./contracts.js";

export type Job = {
  kind: "daily" | "weekly" | "shabbat" | "chag";
  /** מפתח היעד – מונע כפילות: תאריך היום / תחילת השבוע / תאריך כניסת השבת */
  key: string;
  slot: Date;
  expires: Date;
  tomorrow?: boolean;
  window?: ClosedWindow;
  label?: ReturnType<typeof windowLabel>;
};

const S = MAIL_CONFIG.schedule;
const H = 3600_000;
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** אם הרגע בתוך חלון סגור – הרגע שאחרי היציאה (+השהיה), אחרת הרגע עצמו */
function afterClosed(t: Date, windows: ClosedWindow[]): Date {
  const w = isClosed(t, windows);
  return w ? new Date(Date.parse(w.to) + S.motzashDelayMin * 60_000) : t;
}

export function dueJobs(prefs: MailPrefs, now: Date, windows: ClosedWindow[]): Job[] {
  const jobs: Job[] = [];
  const today = ilParts(now).date;
  const t = now.getTime();
  const open = !isClosed(now, windows);
  if (!open) return jobs;

  // ── יומי ──
  if (prefs.types.daily) {
    const slot = ilToDate(today, prefs.dailyHour);
    const expires = new Date(slot.getTime() + S.graceHours.daily * H);
    if (t >= slot.getTime() && t < expires.getTime() && !isClosed(slot, windows)) {
      const tomorrow = prefs.dailyHour >= 17;
      jobs.push({ kind: "daily", key: tomorrow ? addDays(today, 1) : today, slot, expires, tomorrow });
    }
  }

  // ── שבועי ──
  if (prefs.types.weekly) {
    let slot: Date | null = null;
    if (prefs.weeklyWhen === "motzash") {
      const last = windows.filter((w) => Date.parse(w.to) <= t && t - Date.parse(w.to) < 2 * 86400_000 && hasShabbat(w)).at(-1);
      if (last) slot = new Date(Date.parse(last.to) + S.motzashDelayMin * 60_000);
    } else {
      for (const d of [today, addDays(today, -1), addDays(today, -2)]) {
        if (weekday(d) !== 0) continue;
        slot = afterClosed(ilToDate(d, S.weeklySundayHour), windows);
      }
    }
    if (slot) {
      const expires = new Date(slot.getTime() + S.graceHours.weekly * H);
      if (t >= slot.getTime() && t < expires.getTime()) jobs.push({ kind: "weekly", key: ilParts(slot).date, slot, expires });
    }
  }

  // ── לקראת שבת / חג ──
  if (prefs.types.shabbat || prefs.types.chag) {
    for (const w of windows.filter((x) => Date.parse(x.from) > t).slice(0, 2)) {
      const label = windowLabel(w);
      const wants = label.kind === "shabbat" ? prefs.types.shabbat : prefs.types.chag || (prefs.types.shabbat && hasShabbat(w));
      if (!wants) continue;
      const start = ilParts(new Date(w.from)).date;
      const latest = Date.parse(w.from) - S.minLeadBeforeClosedH * H;
      let slot = prefs.shabbatWhen === "thu-eve" ? ilToDate(addDays(start, -1), S.shabbatEveHour) : ilToDate(start, S.shabbatMorningHour);
      if (slot.getTime() > latest) slot = new Date(latest - H);
      slot = afterClosed(slot, windows);
      if (slot.getTime() > latest) continue;
      const kind = label.kind;
      const expires = new Date(Math.min(slot.getTime() + S.graceHours[kind] * H, latest));
      if (t >= slot.getTime() && t < expires.getTime()) jobs.push({ kind, key: start, slot, expires, window: w, label });
      // השלמה: מי שהמייל שלו לא יצא בערב הקודם (מכסה יומית מלאה / תקלה) – מקבל אותו בבוקר יום הכניסה.
      // אותו מפתח – לעולם לא פעמיים. כך העומס של חמישי מתפזר על יומיים.
      else if (prefs.shabbatWhen === "thu-eve" && t >= expires.getTime()) {
        const catchUp = afterClosed(ilToDate(start, S.shabbatMorningHour), windows);
        if (t >= catchUp.getTime() && t < latest) jobs.push({ kind, key: start, slot: catchUp, expires: new Date(latest), window: w, label });
      }
    }
  }
  return jobs;
}

/** המועדים המתוכננים הבאים בטווח שעות – לאיחוד אירוע במייל שעומד לצאת ממילא */
export function upcomingJobs(prefs: MailPrefs, now: Date, windows: ClosedWindow[], hours: number): Job[] {
  const seen = new Set<string>();
  const out: Job[] = [];
  for (let h = 1; h <= hours; h++) {
    for (const j of dueJobs(prefs, new Date(now.getTime() + h * H), windows)) {
      const k = `${j.kind}:${j.key}`;
      if (!seen.has(k)) { seen.add(k); out.push(j); }
    }
  }
  return out;
}
