/**
 * מחשבון קיבולת: כמה מיילים ביום ובחודש לפי מספר מנויים ותמהיל העדפות – מול מכסת הספק.
 * הערכה שמרנית (עליונה). משמש את המעבדה ואת התיעוד (docs/mail.md).
 */
import { MAIL_CONFIG, PROVIDER_LIMITS } from "./config.js";

export type Mix = {
  /** שיעור המנויים שבחרו כל סוג (0..1) */
  daily: number; weekly: number; shabbat: number; chag: number; changes: number; special: number;
  /** כמה אירועי שינוי/מיוחד בשבוע מגיעים בממוצע למנוי שבחר בהם (אחרי צינון ומיזוג) */
  eventsPerWeek: number;
  /** הצטרפויות חדשות ביום (מייל אימות + ברוכים הבאים) */
  signupsPerDay: number;
};

export const DEFAULT_MIX: Mix = { daily: 0.3, weekly: 0.8, shabbat: 0.85, chag: 0.8, changes: 0.6, special: 0.7, eventsPerWeek: 1.2, signupsPerDay: 3 };

/** שבוע טיפוסי: יומי 6 ימים (לא בשבת), שבועי 1, שבת 1, חג ~0.25 בממוצע שנתי */
export function estimate(subs: number, mix: Mix = DEFAULT_MIX) {
  const perWeek = {
    daily: subs * mix.daily * 6,
    weekly: subs * mix.weekly,
    shabbat: subs * mix.shabbat,
    chag: subs * mix.chag * 0.25,
    // אירועים: מי שמקבל יומי – האירוע מתמזג ליומי; תקרה של 4 בשבוע למי שאינו יומי
    events: subs * (1 - mix.daily) * Math.max(mix.changes, mix.special) * Math.min(mix.eventsPerWeek, MAIL_CONFIG.frequency.maxPerWeekWithoutDaily - 2),
    system: mix.signupsPerDay * 7 * 2,
  };
  const week = Object.values(perWeek).reduce((a, b) => a + b, 0);
  // היום העמוס: מייל השבת יוצא חמישי בערב, ומה שלא נכנס במכסה – בשישי בבוקר (schedule.ts → השלמה).
  // לכן העומס נמדד על חמישי+שישי יחד, ומחולק לשניים; השמרני מבין זה לבין "חמישי בלי שבת"
  const twoDays = 2 * subs * mix.daily + subs * mix.shabbat + (perWeek.events * 2) / 7 + mix.signupsPerDay * 4;
  const peakDay = Math.max(twoDays / 2, subs * mix.daily + (perWeek.events * 2) / 7 + mix.signupsPerDay * 2);
  return { perWeek, week: Math.ceil(week), month: Math.ceil(week * 4.35), peakDay: Math.ceil(peakDay) };
}

/** כמה מנויים נכנסים במכסה של ספק נתון */
export function fits(provider: keyof typeof PROVIDER_LIMITS | string, mix: Mix = DEFAULT_MIX) {
  const lim = PROVIDER_LIMITS[provider] ?? PROVIDER_LIMITS.resend!;
  const cap = { day: lim.perDay * MAIL_CONFIG.budget.safety * (1 - MAIL_CONFIG.budget.reserve), month: lim.perMonth * MAIL_CONFIG.budget.safety };
  let n = 0;
  while (n < 100_000) {
    const e = estimate(n + 1, mix);
    if (e.peakDay > cap.day || e.month > cap.month) break;
    n++;
  }
  return { provider, maxSubscribers: n, limits: lim };
}

export function table(sizes = [25, 50, 100, 250, 500, 1000], mix: Mix = DEFAULT_MIX) {
  return sizes.map((s) => ({ subs: s, ...estimate(s, mix) }));
}
