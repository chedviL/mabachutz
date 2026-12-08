/**
 * מודל התוכן של מייל – מבנה בלבד, בלי HTML. נבנה דטרמיניסטית מקובצי התא (build.ts),
 * ומרונדר ל-HTML ולטקסט פשוט (render/). כל מספר כאן מגיע ישירות מהנתונים.
 */
import type { WeatherCode } from "@mabachutz/core";
import type { AnyMailKind } from "../contracts.js";
import type { Tone } from "../theme.js";

export type Link = { label: string; url: string };

export type Section =
  /** כותרת מקום ראשית: טווח טמפרטורות, מורגשת, משפט אנושי */
  | { type: "hero"; place: string; label: string; min: number; max: number; feel: { min: number; max: number } | null; sentence: string; code: WeatherCode; link: string; compact?: boolean }
  /** המלצות מעשיות – מה ללבוש, מה לקחת, רעיון */
  | { type: "advice"; items: { key: "wear" | "take" | "tip" | "kids" | "walk" | "laundry" | "shul"; title: string; text: string; link?: string | undefined }[] }
  /** חלקי היום / חלקי השבת */
  | { type: "parts"; title: string; parts: { label: string; t: number; feel: number; rainProb: number; code: WeatherCode; night?: boolean | undefined }[] }
  /** שעות הגשם: רצועה שעתית של סיכוי */
  | { type: "rain"; title: string; text: string; hours: { label: string; prob: number }[]; link: string }
  /** שורת ימים עם פס טווח טמפרטורה */
  | { type: "days"; title: string; rows: { date: string; label: string; min: number; max: number; rainProb: number; rainSum: number; code: WeatherCode; note: string; link: string; mark?: "rain" | "hot" | "good" | undefined }[]; scale: { min: number; max: number } }
  /** נקודות חשובות */
  | { type: "highlights"; title: string; items: { icon: "rain" | "warm" | "cold" | "good" | "wind" | "dust" | "info"; text: string }[] }
  /** זמני שבת/חג */
  | { type: "times"; title: string; place: string; in: string; out: string; note: string }
  /** אירועי שינוי */
  | { type: "events"; items: { what: string; when: string; where: string; why: string; action: string; severity: 1 | 2 | 3; link: Link }[] }
  /** לעומת אתמול */
  | { type: "compare"; text: string; diff: number }
  | { type: "text"; text: string; muted?: boolean }
  | { type: "button"; label: string; url: string; secondary?: Link | undefined }
  | { type: "divider" };

export type AlertBlock = { title: string; text: string; level: "yellow" | "orange" | "red" | null; url: string; until: string | null };

export type EmailModel = {
  kind: AnyMailKind;
  subject: string;
  /** שורת התצוגה המקדימה בתיבת הדואר */
  preheader: string;
  /** שם הסדרה – שורה קטנה מעל הכותרת */
  series: string;
  greeting: string;
  /** שורה ראשית גדולה */
  title: string;
  dateLine: string;
  tone: Tone;
  /** אזהרות רשמיות – ראשונות, כלשונן */
  alerts: AlertBlock[];
  sections: Section[];
  /** מקור ושעת עדכון */
  source: string;
  footer: { manage: string; unsub: string } | null;
  siteUrl: string;
};
