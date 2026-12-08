/**
 * פעילויות שלא הוגדרו מראש (advisor-design 5.2, 17.2): פרופיל נוחות קרוב + ציון לכל שעה.
 * הפרופיל הוא בסיס לשיפוט של היועץ, לא פסיקה. כשההתאמה כללית – הביטחון נמוך.
 */
import type { Hour } from "../contracts/index.js";
import { hhmm } from "../time/index.js";

export type ActivityProfile = {
  id: string;
  label: string;
  minFeel: number; maxFeel: number; maxRainProb: number; maxWind: number;
  maxRh?: number;
  /** מילים שמצביעות על הפרופיל (נבדקות אחרי נרמול עברית) */
  words: string[];
};

export const ACTIVITY_PROFILES: ActivityProfile[] = [
  { id: "laundry", label: "ייבוש כביסה בחוץ", minFeel: -50, maxFeel: 60, maxRainProb: 30, maxWind: 45, maxRh: 75, words: ["כביסה", "כביסות", "לתלות", "לייבש", "ייבוש"] },
  { id: "sit-outside", label: "ישיבה ואירוח בחוץ", minFeel: 17, maxFeel: 29, maxRainProb: 25, maxWind: 22, words: ["אירוע", "חצר", "מרפסת", "פיקניק", "מנגל", "על האש", "לשבת בחוץ", "גינה", "ארוחה בחוץ", "סוכה", "מסיבה"] },
  { id: "walk", label: "הליכה", minFeel: 12, maxFeel: 26, maxRainProb: 30, maxWind: 30, words: ["הליכה", "ללכת", "לטייל", "טיול", "טיולים", "ריצה", "לרוץ", "לצעוד"] },
  { id: "kids-out", label: "יציאה עם ילדים לגן שעשועים/פארק", minFeel: 13, maxFeel: 28, maxRainProb: 25, maxWind: 28, words: ["גן שעשועים", "פארק", "ילדים בחוץ", "גינה ציבורית", "נדנדות"] },
  { id: "bike", label: "רכיבה על אופניים", minFeel: 8, maxFeel: 30, maxRainProb: 20, maxWind: 25, words: ["אופניים", "רכיבה", "לרכוב", "קורקינט"] },
  { id: "beach", label: "ים וחוף", minFeel: 24, maxFeel: 34, maxRainProb: 20, maxWind: 25, words: ["ים", "חוף", "לשחות", "בריכה"] },
  { id: "photo", label: "צילומים בחוץ", minFeel: 6, maxFeel: 32, maxRainProb: 30, maxWind: 35, words: ["צילום", "צילומים", "צילומי", "לצלם", "מצלמה", "צלם", "צלמת", "סשן"] },
  { id: "drive", label: "נסיעה", minFeel: -50, maxFeel: 60, maxRainProb: 50, maxWind: 50, words: ["נסיעה", "לנסוע", "נוסעים", "לנהוג", "כביש"] },
];

export const GENERAL_PROFILE: ActivityProfile = { id: "general", label: "פעילות בחוץ (כללי)", minFeel: 10, maxFeel: 30, maxRainProb: 35, maxWind: 35, words: [] };

export type HourVerdict = { at: string; ok: boolean; why: string[] };

/** לכל שעה: מתאים או לא, ולמה */
export function judgeHours(hours: Hour[], p: ActivityProfile): HourVerdict[] {
  return hours.map((h) => {
    const why: string[] = [];
    if (h.rainProb > p.maxRainProb) why.push("גשם");
    if (h.feel < p.minFeel) why.push("קר");
    if (h.feel > p.maxFeel) why.push("חם");
    if (h.wind > p.maxWind) why.push("רוח");
    if (p.maxRh != null && h.rh > p.maxRh) why.push("לח");
    if (h.code === "dust" && p.id !== "drive" && p.id !== "laundry") why.push("אובך");
    return { at: h.at, ok: why.length === 0, why };
  });
}

/** רצפים מתאימים, הארוך קודם */
export function goodRuns(v: HourVerdict[], minLen = 1): { from: string; to: string; hours: number }[] {
  const runs: HourVerdict[][] = [];
  let cur: HourVerdict[] = [];
  for (const x of v) { if (x.ok) cur.push(x); else { if (cur.length) runs.push(cur); cur = []; } }
  if (cur.length) runs.push(cur);
  return runs.filter((r) => r.length >= minLen).sort((a, b) => b.length - a.length).map((r) => ({
    from: hhmm(r[0]!.at), to: hhmm(new Date(Date.parse(r.at(-1)!.at) + 3600_000).toISOString()), hours: r.length,
  }));
}

/** הסיבה השכיחה לאי־התאמה */
export function mainObstacle(v: HourVerdict[]): string | null {
  const c = new Map<string, number>();
  for (const x of v) for (const w of x.why) c.set(w, (c.get(w) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
