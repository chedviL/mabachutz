/** spec 9.12 – תשובות מתבנית, ישירות מתוצאות הכלים. משמשות כשה-AI לא זמין או נכשל באימות. */
import type { Block } from "@mabachutz/core";
import type { Intent } from "./intents.js";

type R = Record<string, any>;

export function templateAnswer(intent: Intent, results: Record<string, R>, label: string): Block[] {
  const c = results.get_clothing, now = results.get_now, rn = results.get_rain_next, d = results.get_daily, cmp = results.compare_places, w = results.get_activity_windows;
  const where = (now ?? c ?? rn ?? d)?.place ?? "";
  const when = label ? ` ${label}` : "";
  const out: Block[] = [];
  if (intent === "clothing" && c) {
    const extras = (c.extras as string[]).length ? ` + ${(c.extras as string[]).join(", ")}` : "";
    out.push({ type: "headline", text: `${c.level}${extras}.` });
    out.push({ type: "text", text: `${where}${when}: ${c.reason}.` });
  } else if (intent === "compare" && cmp) {
    out.push({ type: "headline", text: `נעים יותר ב${cmp.more_pleasant}.` });
    out.push({ type: "text", text: (cmp.rows as R[]).map((r) => `${r.place}: ${r.temp}°, מורגש ${r.feels_like}°, סיכוי לגשם ${r.rain_chance}%`).join(" · ") });
  } else if (intent === "activity" && w) {
    const ws = w.windows as R[];
    out.push({ type: "headline", text: ws.length ? `הזמן הטוב ביותר: ${ws[0]!.from}–${ws[0]!.to}.` : "לא נמצא היום חלון נוח לזה." });
    if (ws[0]) out.push({ type: "text", text: `${ws[0].why}.${ws[1] ? ` חלופה: ${ws[1].from}–${ws[1].to}.` : ""}` });
  } else if ((intent === "rain" || rn) && rn) {
    out.push({ type: "headline", text: rn.rain ? `גשם צפוי בערך מ-${rn.from} עד ${rn.to}.` : `לא צפוי גשם ב-${rn.hours_checked} השעות הקרובות.` });
    out.push({ type: "text", text: `${where}. הערכה לפי התחזית השעתית – לא מדויק לדקות.` });
  } else if (d) {
    const day = (d.days as R[])[0];
    if (day) {
      out.push({ type: "headline", text: `${day.day}: ${day.min}°–${day.max}°, ${day.rain_chance >= 40 ? `סיכוי לגשם ${day.rain_chance}%` : "כנראה יבש"}.` });
      out.push({ type: "text", text: (day.parts as R[]).map((p) => `${p.part} ${p.temp}°`).join(" · ") });
    }
  } else if (now) {
    out.push({ type: "headline", text: `${now.temp}°, מורגש ${now.feels_like}°.` });
    out.push({ type: "text", text: `${where}, תחזית לשעה ${now.hour}.${now.feels_note ? ` ${now.feels_note}.` : ""}` });
  }
  if (out.length === 0) out.push({ type: "headline", text: "לא הצלחתי לענות על זה כרגע. נסו לנסח אחרת או לבחור מקום במפה." });
  return out;
}

export const OUT_OF_SCOPE: Block[] = [
  { type: "headline", text: "אני עונה רק על מזג אוויר בארץ." },
  { type: "followups", items: ["מה ללבוש היום?", "יהיה גשם מחר?", "איך יהיה בשבת?"] },
];
