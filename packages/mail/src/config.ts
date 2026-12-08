/**
 * הגדרות שירות המיילים – כל המספרים במקום אחד, לכיוונון בלי לגעת בקוד.
 * (שמות, כותרות וטקסטים – ב-texts.ts.)  אפיון: 12א.
 */
export const MAIL_CONFIG = {
  /** מקומות למנוי (12א.2) */
  maxPlaces: 3,

  /** שעות שליחה לתחזית היומית. 20 = "ערב קודם" – התחזית למחר נשלחת ב-20:00 */
  dailyHours: [5, 6, 7, 8, 20] as const,
  defaultDailyHour: 6,

  schedule: {
    /** סיכום שבועי ביום ראשון */
    weeklySundayHour: 7,
    /** סיכום שבועי במוצאי שבת: כמה דקות אחרי סוף חלון השבת (שכבר כולל +20 דק' אחרי היציאה המאוחרת) – יחד: כשעה (12א.2) */
    motzashDelayMin: 40,
    /** לקראת שבת: חמישי 18:00 או שישי 07:00 */
    shabbatEveHour: 18,
    shabbatMorningHour: 7,
    /** כמה שעות אחרי מועד השליחה עוד מותר לשלוח (אם הריצה התעכבה). אחר כך – מדלגים, לא שולחים באיחור */
    graceHours: { daily: 2, weekly: 5, shabbat: 6, chag: 6 },
    /** לקראת שבת/חג – לעולם לא פחות מכך לפני הכניסה */
    minLeadBeforeClosedH: 2,
  },

  /** תדירות (12א.2) */
  frequency: {
    /** עד מייל אחד ביום (חוץ מאזהרה רשמית ומייל אימות) */
    maxPerDay: 1,
    /** עד 4 בשבוע למי שלא בחר תחזית יומית */
    maxPerWeekWithoutDaily: 4,
    /** אותו סוג אירוע לאותו מקום – לא לפני שעברו */
    cooldownHours: 24,
    /** אירוע שהתגלה עד כך וכך שעות לפני מייל מתוכנן – מצורף אליו במקום מייל נפרד */
    mergeIntoScheduledWithinH: 8,
  },

  /** נתונים ישנים מזה – לא שולחים תחזית (14) */
  maxDataAgeHours: 6,

  /** ספי "משהו משתנה" ו"עדכונים מיוחדים" (12א.5). מנוע אחד גם להתראות (12). */
  thresholds: {
    /** התקררות / התחממות בין ימים: שינוי במקס' היומי לעומת היום */
    dayToDayDelta: 5,
    /** שינוי בתחזית בין ריצות למקס' של מחר / שבת */
    revisionDelta: 3,
    /** גשם משמעותי: סיכוי + כמות "בינונית" ומעלה, אחרי ימים יבשים */
    rain: { prob: 60, mm: 5, dryDaysBefore: 2 },
    /** גשם שנוסף / בוטל בין ריצות: מעבר בין "יבש" ל"גשום" */
    rainFlip: { wetProb: 60, wetMm: 1, dryProb: 30 },
    /** הקדמה / דחייה של גשם בין ריצות */
    rainShiftHours: 4,
    /** שרב / גל חום */
    heat: { max: 35, extremeMax: 38, days: 2 },
    /** גל קור */
    cold: { min: 3, feelMin: 0 },
    /** רוח חזקה (משבים/מהירות מקס' בקמ"ש) */
    wind: 50,
    /** כמה ימים קדימה בודקים אירועים */
    horizonDays: 3,
  },

  /** מכסות – תקציב קשיח מתחת למכסת הספק (16.7). חריגה = עצירה, לא חיוב */
  budget: {
    /** מרווח ביטחון מתחת למכסת הספק */
    safety: 0.95,
    /** חלק מהמכסה היומית ששמור למיילי אימות ולאזהרות רשמיות */
    reserve: 0.1,
    /** התראה לבעלת האתר */
    warnAt: 0.8,
  },

  /** סדר עדיפויות כשמתקרבים למכסה (12א.9) – הקטן קודם */
  priority: { verify: 0, alert: 1, shabbat: 2, chag: 2, weekly: 3, special: 4, changes: 5, daily: 6, welcome: 0, manage: 0 } as Record<string, number>,

  /** אימות ומחיקה (12א.4, 12א.8) */
  verifyTtlHours: 24,
  purgePendingHours: 48,
  sendsRetentionDays: 30,
  softBounceLimit: 3,

  /** הגבלת קצב לטופס (מניעת ניצול) */
  rate: {
    perEmail: { perWindow: 1, windowMin: 10, perDay: 3 },
    perClient: { perHour: 5, perDay: 20 },
    /** תקרה כללית ליום – מעבר לה הטופס עונה "נסו מחר" */
    verifyPerDay: 40,
    /** טופס שנשלח מהר מכך מרגע ההצגה – כנראה בוט */
    minFillMs: 2500,
  },

  /** ניסיונות חוזרים מול הספק */
  retry: { attempts: 3, baseDelayMs: 800 },
} as const;

/** מכסות הספקים – מהתיעוד הרשמי (נבדק 08/12/2026, docs/mail.md). לעדכן אם הספק משנה. */
export const PROVIDER_LIMITS: Record<string, { perDay: number; perMonth: number }> = {
  resend: { perDay: 100, perMonth: 3000 },
  brevo: { perDay: 300, perMonth: 9000 },
  /** Cloudflare Email Service במסלול החינמי – רק לכתובות מאומתות בחשבון: מתאים לשליחות בדיקה בלבד */
  "cloudflare-verified": { perDay: 100, perMonth: 3000 },
  outbox: { perDay: 100_000, perMonth: 1_000_000 },
};
