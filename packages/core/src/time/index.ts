export const TZ = "Asia/Jerusalem";

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** חלקי תאריך בשעון ישראל */
export function ilParts(d: Date): { date: string; hour: number; minute: number } {
  // מטמון: אותן שעות חוזרות בכל התאים (Intl איטי). התוצאה טהורה לפי הזמן.
  const ms = d.getTime();
  const hit = partsCache.get(ms);
  if (hit) return hit;
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  const out = Object.freeze({ date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) });
  if (partsCache.size > 20_000) partsCache.clear();
  partsCache.set(ms, out);
  return out;
}
const partsCache = new Map<number, { date: string; hour: number; minute: number }>();

export function hhmm(iso: string): string {
  const { hour, minute } = ilParts(new Date(iso));
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** spec 5.4 – חלקי יום */
export const DAY_PARTS = [
  { id: "morning", label: "בוקר", from: 6, to: 11 },
  { id: "noon", label: "צהריים", from: 11, to: 15 },
  { id: "afternoon", label: "אחה\"צ", from: 15, to: 18 },
  { id: "evening", label: "ערב", from: 18, to: 22 },
] as const;

/** האינדקס של השעה הקרובה ביותר ל-now במערך שעתי */
export function nearestHourIndex(hours: { at: string }[], now: Date): number {
  let best = 0, bestD = Infinity;
  hours.forEach((h, i) => {
    const d = Math.abs(new Date(h.at).getTime() - now.getTime());
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

const HE_DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
export function hebDayName(date: string, today: string): string {
  if (date === today) return "היום";
  const diff = Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
  if (diff === 1) return "מחר";
  return HE_DAYS[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? date;
}

/** תאריך+שעה בשעון ישראל → Date (מטפל בשעון קיץ) */
export function ilToDate(date: string, hour: number, minute = 0): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  let guess = Date.UTC(y, m - 1, d, hour - 2, minute);
  for (let i = 0; i < 2; i++) {
    const p = ilParts(new Date(guess));
    const diff = (hour - p.hour) * 60 + (minute - p.minute) + (p.date === date ? 0 : p.date < date ? 1440 : -1440);
    guess += diff * 60_000;
  }
  return new Date(guess);
}

export function addDays(date: string, n: number): string {
  const x = new Date(`${date}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

/** spec 13 – האם רגע נתון בתוך חלון סגירה (טהור, בלי hebcal – מתאים לדפדפן) */
export function isClosed<W extends { from: string; to: string }>(now: Date, windows: W[]): W | null {
  const t = now.getTime();
  return windows.find((w) => t >= Date.parse(w.from) && t < Date.parse(w.to)) ?? null;
}
