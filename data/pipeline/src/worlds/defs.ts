/**
 * עולמות בדיקה (advisor-design 12.2): מצבי מזג אוויר קפואים + שעון קבוע.
 * סינתטיים ודטרמיניסטיים – כדי לבדוק שהיועץ מגיב לנתונים, ולא לניסוחים צפויים.
 * הקובץ טהור (בלי node) – הרשימה נכתבת גם ל-index.json עבור דף המעבדה.
 */
export type Front = {
  /** מתי החזית מגיעה לחוף במרכז (ISO, שעון ישראל) */
  start: string;
  speedKmh: number;
  durationH: number;
  maxMm: number;
  /** כמה מעלות מתקרר במהלך החזית */
  cool: number;
};

export type WorldDef = {
  id: string;
  label: string;
  description: string;
  /** "עכשיו" של העולם */
  clock: string;
  /** טמפ' ממוצעת יומית בגובה פני הים במרכז, לפי יום יחסי: אתמול, היום, מחר ... (8 ערכים) */
  seaMean: number[];
  /** משרעת יומית (מעלות) */
  amp: number;
  fronts: Front[];
  wind: { base: number; dir: number; afternoon: number };
  rh: number;
  cloud: number;
  /** ימים יחסיים עם אובך */
  dustDays?: number[];
  /** המדידה פחות התחזית (מעלות) */
  obsBias: number;
  /** "התחזית הקודמת": הפרש למקס' של מחר והזזה של החזית הראשונה (שעות) */
  prev: { tomorrowShift: number; frontShiftH: number };
};

export const WORLDS: WorldDef[] = [
  {
    id: "rainy-winter", label: "יום גשום בחורף", description: "חזית עם גשם מהבוקר עד אחה\"צ, קר ורטוב, מתבהר בערב. המדידה קרה מהתחזית.",
    clock: "2026-12-08T07:30:00+02:00",
    seaMean: [16.5, 14.5, 13.5, 14, 15, 16, 16.5, 16.5], amp: 3.5,
    fronts: [
      { start: "2026-12-08T05:00:00+02:00", speedKmh: 22, durationH: 9, maxMm: 3, cool: 2 },
      { start: "2026-12-12T02:00:00+02:00", speedKmh: 30, durationH: 6, maxMm: 1.5, cool: 1 },
    ],
    wind: { base: 16, dir: 255, afternoon: 4 }, rh: 72, cloud: 45, obsBias: -1.8,
    prev: { tomorrowShift: 3, frontShiftH: -4 },
  },
  {
    id: "sharav", label: "שרב", description: "חם מאוד ויבש, רוח מזרחית, לחות נמוכה. שובר ביום חמישי.",
    clock: "2027-05-11T10:00:00+03:00",
    seaMean: [25, 30, 31.5, 27, 24, 23, 23, 24], amp: 6.5,
    fronts: [], wind: { base: 17, dir: 95, afternoon: 6 }, rh: 18, cloud: 5, obsBias: 0.8,
    prev: { tomorrowShift: -2, frontShiftH: 0 },
  },
  {
    id: "windy", label: "יום רוחות", description: "רוח מערבית חזקה שמתחזקת אחה\"צ, ממטרים קלים בצהריים, קריר.",
    clock: "2027-01-19T08:00:00+02:00",
    seaMean: [13.5, 13, 12.5, 13.5, 14.5, 15, 15, 15.5], amp: 3,
    fronts: [{ start: "2027-01-19T12:00:00+02:00", speedKmh: 35, durationH: 5, maxMm: 1.2, cool: 1 }],
    wind: { base: 30, dir: 240, afternoon: 14 }, rh: 62, cloud: 55, obsBias: 0.2,
    prev: { tomorrowShift: 0, frontShiftH: 3 },
  },
  {
    id: "pleasant", label: "יום נעים", description: "אביב: שמש, 20–25 מעלות, בריזה קלה, בלי גשם.",
    clock: "2027-04-06T09:00:00+03:00",
    seaMean: [20, 20.5, 21, 21.5, 21, 20, 20.5, 21], amp: 5,
    fronts: [], wind: { base: 10, dir: 290, afternoon: 8 }, rh: 55, cloud: 12, obsBias: 0.3,
    prev: { tomorrowShift: -1, frontShiftH: 0 },
  },
  {
    id: "dusty", label: "אובך", description: "אובך ורוח דרום־מזרחית היום ומחר, חמים ויבש, התקררות בהמשך השבוע.",
    clock: "2027-03-16T09:00:00+02:00",
    seaMean: [19, 23, 22, 18, 16.5, 17.5, 19, 20], amp: 6,
    fronts: [], wind: { base: 22, dir: 150, afternoon: 6 }, rh: 25, cloud: 30, dustDays: [0, 1], obsBias: 0.5,
    prev: { tomorrowShift: 2, frontShiftH: 0 },
  },
  {
    id: "thursday-shabbat", label: "חמישי בערב, גשם בשבת", description: "חמישי בערב. גשם נכנס בליל שבת ומתבהר בשבת בצהריים.",
    clock: "2026-12-10T19:00:00+02:00",
    seaMean: [15, 15, 14, 12, 13, 15, 16, 16], amp: 4,
    fronts: [{ start: "2026-12-11T21:00:00+02:00", speedKmh: 25, durationH: 10, maxMm: 2.5, cool: 2 }],
    wind: { base: 14, dir: 250, afternoon: 5 }, rh: 65, cloud: 35, obsBias: -0.4,
    prev: { tomorrowShift: 0, frontShiftH: -6 },
  },
];
