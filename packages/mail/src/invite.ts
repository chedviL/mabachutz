/**
 * מתי להציע את ההצטרפות למיילים (12א.3) – החלטה טהורה, נבדקת בבדיקות, בלי DOM.
 * הרעיון: רק אחרי שהאתר כבר נתן ערך, רק בזמן שימוש פעיל (לשונית גלויה, לא בהמתנה), ולעולם לא באמצע פעולה.
 */
export const INVITE = {
  /** ביקור ראשון: זמן שימוש פעיל לפני הצעה (ברירת מחדל לבדיקה: 90–120 שנ') */
  firstVisitMs: 90_000,
  /** ביקור חוזר */
  returningMs: 45_000,
  /** בלי מגע/הקלדה/גלילה יותר מזה – הזמן לא נספר (המשתמש לא באמת פעיל) */
  idleCutoffMs: 30_000,
  /** שקט מאז הפעולה האחרונה לפני שמופיעים – לא מפריעים באמצע */
  quietMs: 6_000,
  /** "לא עכשיו" */
  laterDays: 30,
  /** "לא, תודה" ראשון – המתנה; שני – לעולם לא */
  noThanksDays: 60,
  noThanksForever: 2,
  /** סגירה ב-✕ – לא בביקור הזה, וגם לא ביומיים הקרובים */
  closeDays: 2,
  /** אחרי כך וכך הצגות בלי תגובה – מפסיקים */
  maxShows: 4,
  /** ביקור חדש = כניסה אחרי הפסקה כזו */
  newVisitGapMs: 30 * 60_000,
};

export type InviteMemory = {
  visits: number;
  lastSeen: number;
  laterUntil: number;
  noThanks: number;
  never: boolean;
  subscribed: boolean;
  shows: number;
};

export const EMPTY_MEMORY: InviteMemory = { visits: 0, lastSeen: 0, laterUntil: 0, noThanks: 0, never: false, subscribed: false, shows: 0 };

export type InviteSignals = {
  /** זמן שימוש פעיל בביקור הזה */
  activeMs: number;
  /** קיבל תשובה מהיועץ */
  answered: boolean;
  /** בחר מקום / פתח חלון מקום */
  placeSelected: boolean;
  /** הזיז את ציר הזמן / צפה בתחזית */
  forecastViewed: boolean;
  /** עכשיו באמצע: מקליד, ממתין לתשובה, גורר מפה, חיפוש פתוח */
  busy: boolean;
  /** מתי הפעולה האחרונה */
  lastActionAt: number;
  /** כבר נסגר/הוצג בביקור הזה */
  shownThisVisit: boolean;
  /** מצב פשוט / ציור – לא מציגים (12א.3) */
  suppressed: boolean;
};

export type InviteDecision = { show: boolean; reason: string };

export function decideInvite(mem: InviteMemory, s: InviteSignals, now: number): InviteDecision {
  if (mem.subscribed) return { show: false, reason: "subscribed" };
  if (mem.never) return { show: false, reason: "never" };
  if (mem.shows >= INVITE.maxShows) return { show: false, reason: "max-shows" };
  if (now < mem.laterUntil) return { show: false, reason: "later" };
  if (s.shownThisVisit) return { show: false, reason: "this-visit" };
  if (s.suppressed) return { show: false, reason: "suppressed" };
  if (!(s.answered || s.placeSelected || s.forecastViewed)) return { show: false, reason: "no-value-yet" };
  const need = mem.visits > 1 ? INVITE.returningMs : INVITE.firstVisitMs;
  if (s.activeMs < need) return { show: false, reason: "too-early" };
  if (s.busy) return { show: false, reason: "busy" };
  if (now - s.lastActionAt < INVITE.quietMs) return { show: false, reason: "mid-action" };
  return { show: true, reason: "ok" };
}

/** תגובות המשתמש – מחזירות זיכרון חדש */
export function onInviteAction(mem: InviteMemory, action: "shown" | "close" | "later" | "no-thanks" | "subscribed", now: number): InviteMemory {
  const day = 86400_000;
  switch (action) {
    case "shown": return { ...mem, shows: mem.shows + 1 };
    case "close": return { ...mem, laterUntil: Math.max(mem.laterUntil, now + INVITE.closeDays * day) };
    case "later": return { ...mem, laterUntil: now + INVITE.laterDays * day };
    case "no-thanks": {
      const n = mem.noThanks + 1;
      return { ...mem, noThanks: n, never: n >= INVITE.noThanksForever, laterUntil: now + INVITE.noThanksDays * day };
    }
    case "subscribed": return { ...mem, subscribed: true };
  }
}

/** בתחילת ביקור: ספירת ביקורים (ביקור חדש אחרי 30 דק' הפסקה) */
export function onVisit(mem: InviteMemory, now: number): InviteMemory {
  const isNew = mem.visits === 0 || now - mem.lastSeen > INVITE.newVisitGapMs;
  return { ...mem, visits: mem.visits + (isNew ? 1 : 0), lastSeen: now };
}

/**
 * מונה זמן פעיל: נספר רק כשהלשונית גלויה ויש פעילות ב-30 השניות האחרונות.
 * tick נקרא כל שנייה מהדפדפן; פונקציה טהורה כדי שאפשר לבדוק.
 */
export function tickActive(activeMs: number, dtMs: number, visible: boolean, lastInputAt: number, now: number): number {
  if (!visible || now - lastInputAt > INVITE.idleCutoffMs) return activeMs;
  return activeMs + Math.min(dtMs, 5_000);
}
