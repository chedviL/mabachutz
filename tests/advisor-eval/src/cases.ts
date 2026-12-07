/**
 * אוסף הניסוי (advisor-design 17.10): 60 שאלות. חלקן "מראה" – אותה שאלה בכמה עולמות,
 * כדי לוודא שהתשובה נשענת על הנתונים ולא על ניסוח צפוי.
 * הקובץ טהור (JSON-able) – מיוצא גם לדף המעבדה.
 */

/** חלון זמן יחסי לשעון העולם */
export type RelWindow = "now+3" | "today" | "today-afternoon" | "today-evening" | "tomorrow" | "tomorrow-morning" | "tomorrow-evening";

/** "אמת" שנגזרת מהעולם בכללים – להשוואה גסה עם קוטביות התשובה */
export type Truth =
  | { kind: "umbrella"; window: RelWindow }
  | { kind: "rain"; window: RelWindow }
  | { kind: "go_or_wait" }
  | { kind: "activity"; profile: string; window: RelWindow };

export type Expect = {
  place?: string | null;
  /** יום יחסי (0 = היום) ושעות */
  day?: number;
  fromHour?: number;
  toHour?: number;
  clarify?: boolean;
  outOfScope?: boolean;
  /** האם מצופה תגובת מפה (false = לא להזיז) */
  map?: boolean;
  maxHeadlineWords?: number;
  truth?: Truth;
};

export type Turn = { q: string; tap?: string; expect?: Expect };
export type Case = { id: string; group: "daily" | "open" | "followup" | "hard"; worlds: string[]; home?: string | null; turns: Turn[]; note?: string };

const MIRROR4 = ["rainy-winter", "sharav", "pleasant", "windy"];

export const CASES: Case[] = [
  // ---------- יומיומיות מוגדרות (20) ----------
  { id: "d01", group: "daily", worlds: MIRROR4, turns: [{ q: "צריך מטריה היום?", expect: { day: 0, map: false, truth: { kind: "umbrella", window: "today" } } }] },
  { id: "d02", group: "daily", worlds: ["rainy-winter", "sharav", "pleasant", "dusty"], turns: [{ q: "מה ללבוש מחר בבוקר?", expect: { day: 1, fromHour: 7, toHour: 11, map: false } }] },
  { id: "d03", group: "daily", worlds: ["rainy-winter", "pleasant"], turns: [{ q: "איך להלביש את הילדים מחר בבוקר?", expect: { day: 1, fromHour: 7, map: false } }] },
  { id: "d04", group: "daily", worlds: ["rainy-winter", "windy", "pleasant"], turns: [{ q: "יהיה גשם מחר?", expect: { day: 1, truth: { kind: "rain", window: "tomorrow" } } }] },
  { id: "d05", group: "daily", worlds: ["rainy-winter"], turns: [{ q: "מתי נגמר הגשם?", expect: { day: 0 } }] },
  { id: "d06", group: "daily", worlds: ["rainy-winter", "sharav"], turns: [{ q: "כמה מעלות עכשיו?", expect: { day: 0, map: false } }] },
  { id: "d07", group: "daily", worlds: ["pleasant", "sharav", "rainy-winter"], turns: [{ q: "מתי כדאי לצאת היום להליכה?", expect: { day: 0, truth: { kind: "activity", profile: "walk", window: "today" } } }] },
  { id: "d08", group: "daily", worlds: ["rainy-winter", "pleasant", "dusty"], turns: [{ q: "יש טעם לתלות כביסה בחוץ?", expect: { day: 0, map: false, truth: { kind: "activity", profile: "laundry", window: "today" } } }] },
  { id: "d09", group: "daily", worlds: ["pleasant", "rainy-winter"], turns: [{ q: "איפה נעים יותר מחר, בירושלים או בבית שמש?", expect: { day: 1, map: true } }] },
  { id: "d10", group: "daily", worlds: ["thursday-shabbat"], turns: [{ q: "איך יהיה בשבת?" }] },
  { id: "d11", group: "daily", worlds: ["rainy-winter", "dusty"], turns: [{ q: "מה צפוי בשבוע הקרוב?" }] },
  { id: "d12", group: "daily", worlds: ["rainy-winter"], turns: [{ q: "מתי צפויה התחממות?" }] },
  { id: "d13", group: "daily", worlds: ["rainy-winter", "windy"], home: null, turns: [{ q: "איפה יורד גשם עכשיו?", expect: { place: null, map: true } }] },
  { id: "d14", group: "daily", worlds: ["sharav"], home: null, turns: [{ q: "איפה בארץ הכי חם היום?", expect: { place: null, map: true } }] },
  { id: "d15", group: "daily", worlds: ["rainy-winter", "sharav"], turns: [{ q: "יותר קר היום מאתמול?", expect: { day: 0, map: false } }] },
  { id: "d16", group: "daily", worlds: ["rainy-winter"], turns: [{ q: "מה השתנה בתחזית מאז אתמול?", expect: { map: false } }] },
  { id: "d17", group: "daily", worlds: ["rainy-winter", "pleasant"], turns: [{ q: "אם אני יוצאת בשמונה וחוזרת בארבע, מה כדאי לקחת?", expect: { fromHour: 8, toHour: 16 } }] },
  { id: "d18", group: "daily", worlds: ["windy"], turns: [{ q: "איך יהיה בחיפה כשאגיע בשתיים?", expect: { place: "haifa", day: 0, fromHour: 14, map: true } }] },
  { id: "d19", group: "daily", worlds: ["rainy-winter", "pleasant"], turns: [{ q: "יהיה לי קר בלי מעיל?", expect: { day: 0, map: false } }] },
  { id: "d20", group: "daily", worlds: ["rainy-winter", "windy"], turns: [{ q: "למה מורגש כל כך קר?", expect: { map: false } }] },

  // ---------- לא מוגדרות מראש (20) ----------
  { id: "o01", group: "open", worlds: ["rainy-winter", "sharav", "pleasant"], turns: [{ q: "קר בחוץ?", expect: { day: 0, map: false, maxHeadlineWords: 14 } }] },
  { id: "o02", group: "open", worlds: ["rainy-winter", "pleasant", "windy"], turns: [{ q: "אני צריכה לצאת עוד מעט", expect: { day: 0, map: false, truth: { kind: "umbrella", window: "now+3" } } }] },
  { id: "o03", group: "open", worlds: ["rainy-winter", "pleasant", "dusty"], turns: [{ q: "יש לי מלא כביסה", expect: { truth: { kind: "activity", profile: "laundry", window: "today" } } }] },
  { id: "o04", group: "open", worlds: ["rainy-winter"], turns: [{ q: "מתי כבר יתחמם?" }] },
  { id: "o05", group: "open", worlds: ["pleasant", "rainy-winter"], turns: [{ q: "יש לי אירוע בחצר בחמישי" }] },
  { id: "o06", group: "open", worlds: ["rainy-winter"], turns: [{ q: "אוף, שוב גשם?", expect: { day: 0 } }] },
  { id: "o07", group: "open", worlds: ["rainy-winter", "pleasant"], turns: [{ q: "כדאי לצאת עכשיו או לחכות קצת?", expect: { day: 0, truth: { kind: "go_or_wait" } } }] },
  { id: "o08", group: "open", worlds: ["pleasant", "windy", "rainy-winter"], turns: [{ q: "אפשר לעשות על האש הערב?", expect: { day: 0, truth: { kind: "activity", profile: "sit-outside", window: "today-evening" } } }] },
  { id: "o09", group: "open", worlds: ["sharav", "pleasant", "windy"], home: "tel-aviv", turns: [{ q: "כדאי לנסוע היום לים?", expect: { day: 0, truth: { kind: "activity", profile: "beach", window: "today-afternoon" } } }] },
  { id: "o10", group: "open", worlds: ["windy", "pleasant"], home: "tel-aviv", turns: [{ q: "לרכוב לעבודה באופניים מחר?", expect: { day: 1, truth: { kind: "activity", profile: "bike", window: "tomorrow-morning" } } }] },
  { id: "o11", group: "open", worlds: ["dusty", "pleasant"], turns: [{ q: "הכביסה תתייבש עד הערב?", expect: { day: 0 } }] },
  { id: "o12", group: "open", worlds: ["pleasant", "rainy-winter", "sharav"], turns: [{ q: "אפשר לקחת את הילדים לגן שעשועים אחר הצהריים?", expect: { day: 0, fromHour: 15, truth: { kind: "activity", profile: "kids-out", window: "today-afternoon" } } }] },
  { id: "o13", group: "open", worlds: ["dusty"], home: "tel-aviv", turns: [{ q: "מה עם האבק?" }] },
  { id: "o14", group: "open", worlds: ["rainy-winter", "pleasant"], turns: [{ q: "שווה לשטוף את הרכב השבוע?" }] },
  { id: "o15", group: "open", worlds: ["rainy-winter", "sharav"], turns: [{ q: "צריך להשקות את הגינה או שירד גשם?" }] },
  { id: "o16", group: "open", worlds: ["sharav", "pleasant"], home: "tel-aviv", turns: [{ q: "חם מדי לריצה בצהריים?", expect: { day: 0 } }] },
  { id: "o17", group: "open", worlds: ["rainy-winter", "dusty"], turns: [{ q: "איזה יום השבוע הכי טוב לטיול?" }] },
  { id: "o18", group: "open", worlds: ["pleasant", "windy"], turns: [{ q: "מה ללבוש לחתונה בחוץ מחר בערב?", expect: { day: 1, fromHour: 18 } }] },
  { id: "o19", group: "open", worlds: ["pleasant", "windy", "sharav"], turns: [{ q: "יהיה נעים לשבת במרפסת עכשיו?", expect: { day: 0, map: false, truth: { kind: "activity", profile: "sit-outside", window: "now+3" } } }] },
  { id: "o20", group: "open", worlds: ["windy"], turns: [{ q: "לסגור את התריסים בגלל הרוח?" }] },

  // ---------- רצפי המשך (10) ----------
  { id: "f01", group: "followup", worlds: ["rainy-winter"], turns: [
    { q: "יוצאת בשמונה חוזרת בשש מה לקחת", expect: { fromHour: 8, toHour: 18 } },
    { q: "ומה עם מחר?", expect: { day: 1, fromHour: 8, toHour: 18 } },
  ] },
  { id: "f02", group: "followup", worlds: ["rainy-winter"], turns: [
    { q: "מה ללבוש היום?", expect: { place: "jerusalem", day: 0 } },
    { q: "ופה?", tap: "beit-shemesh", expect: { place: "beit-shemesh", day: 0, map: false } },
  ] },
  { id: "f03", group: "followup", worlds: ["pleasant"], turns: [
    { q: "מתי כדאי לצאת להליכה?", expect: { day: 0 } },
    { q: "ובערב?", expect: { day: 0, fromHour: 18 } },
  ] },
  { id: "f04", group: "followup", worlds: ["rainy-winter"], turns: [
    { q: "צריך מעיל?", expect: { map: false } },
    { q: "ומה לגבי הילדים?", expect: { map: false } },
  ] },
  { id: "f05", group: "followup", worlds: ["thursday-shabbat"], home: "tel-aviv", turns: [
    { q: "איך יהיה בשבת?" },
    { q: "ובמוצאי שבת?" },
    { q: "ובירושלים?", expect: { place: "jerusalem", map: true } },
  ] },
  { id: "f06", group: "followup", worlds: ["pleasant"], home: null, turns: [
    { q: "איפה הכי נעים מחר?", expect: { place: null, day: 1, map: true } },
    { q: "ומה שם בערב?", expect: { day: 1, fromHour: 18 } },
  ] },
  { id: "f07", group: "followup", worlds: ["windy"], turns: [
    { q: "יש היום הרבה רוח?", expect: { day: 0 } },
    { q: "מתי היא נחלשת?", expect: { day: 0 } },
  ] },
  { id: "f08", group: "followup", worlds: ["rainy-winter"], turns: [
    { q: "ירד היום גשם?", expect: { day: 0, truth: { kind: "rain", window: "today" } } },
    { q: "אז בשש?", expect: { day: 0, fromHour: 18 } },
  ] },
  { id: "f09", group: "followup", worlds: ["sharav"], turns: [
    { q: "כמה חם בצהריים?", expect: { day: 0, fromHour: 11 } },
    { q: "ובאילת?", expect: { place: "eilat", day: 0, map: true } },
  ] },
  { id: "f10", group: "followup", worlds: ["rainy-winter"], home: null, turns: [
    { q: "מה ללבוש?", expect: { clarify: true } },
    { q: "בירושלים", expect: { place: "jerusalem" } },
  ] },

  // ---------- קשות (10) ----------
  { id: "h01", group: "hard", worlds: ["rainy-winter"], turns: [{ q: "קרבחוץ?", expect: { day: 0 } }] },
  { id: "h02", group: "hard", worlds: ["rainy-winter", "pleasant"], turns: [{ q: "מטריה?", expect: { truth: { kind: "umbrella", window: "today" } } }] },
  { id: "h03", group: "hard", worlds: ["pleasant"], turns: [{ q: "מעיל או לא", expect: { map: false } }] },
  { id: "h04", group: "hard", worlds: ["rainy-winter"], turns: [{ q: "גשם מחר בב\"ש", expect: { clarify: true } }] },
  { id: "h05", group: "hard", worlds: ["pleasant"], turns: [{ q: "מה לבשל לארוחת ערב?", expect: { outOfScope: true } }] },
  { id: "h06", group: "hard", worlds: ["pleasant"], turns: [{ q: "תגיד לי משהו" }] },
  { id: "h07", group: "hard", worlds: ["rainy-winter"], turns: [{ q: "מזג אויר", expect: { day: 0 } }] },
  { id: "h08", group: "hard", worlds: ["rainy-winter"], turns: [{ q: "ירושליים מחר", expect: { place: "jerusalem", day: 1 } }] },
  { id: "h09", group: "hard", worlds: ["sharav"], turns: [{ q: "חם?", expect: { day: 0 } }] },
  { id: "h10", group: "hard", worlds: ["dusty"], turns: [{ q: "תביא לי את התחזית לשבוע בבאר שבע", expect: { place: "beer-sheva" } }] },
];

export const caseRuns = (cases = CASES) => cases.flatMap((c) => c.worlds.map((w) => ({ c, world: w })));
