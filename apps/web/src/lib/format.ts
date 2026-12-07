import { addDays, hhmm, ilParts } from "@mabachutz/core/time";
import { he } from "../i18n/he";

const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
export const deg = (n: number) => `${Math.round(n)}°`;

export function dayLabel(date: string, nowMs = Date.now()): string {
  const today = ilParts(new Date(nowMs)).date;
  if (date === today) return he.today;
  if (date === addDays(today, 1)) return he.tomorrow;
  if (date === addDays(today, -1)) return he.yesterday;
  const d = DAYS[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? "";
  return d === "שבת" ? "שבת" : `${he.dayPrefix} ${d}`;
}

/** "מחר 08:00" */
export function whenLabel(ms: number, nowMs = Date.now()): string {
  const iso = new Date(ms).toISOString();
  return `${dayLabel(ilParts(new Date(ms)).date, nowMs)} ${hhmm(iso)}`;
}
export { hhmm };
