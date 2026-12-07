/** "אמת" מהעולם, בכללים (לא מהיועץ) – ובדיקת קוטביות גסה של התשובה מולה. */
import { ACTIVITY_PROFILES, type Cell, THRESHOLDS, addDays, hoursIn, ilParts, ilToDate, isWetHour, judgeHours } from "@mabachutz/core";
import { FactBook, type StoreV2, ToolsV2 } from "@mabachutz/advisor";
import type { RelWindow, Truth } from "./cases.js";

export function relWindow(w: RelWindow, now: Date): { from: string; to: string } {
  const today = ilParts(now).date, tm = addDays(today, 1);
  const at = (d: string, h: number) => ilToDate(d, h).toISOString();
  const nowIso = now.toISOString();
  switch (w) {
    case "now+3": return { from: nowIso, to: new Date(now.getTime() + 3 * 3600_000).toISOString() };
    case "today": return ilParts(now).hour >= 20 ? { from: nowIso, to: new Date(now.getTime() + 4 * 3600_000).toISOString() } : { from: nowIso, to: at(today, 20) };
    case "today-afternoon": return { from: at(today, 15), to: at(today, 18) };
    case "today-evening": return { from: at(today, 18), to: at(today, 22) };
    case "tomorrow": return { from: at(tm, 7), to: at(tm, 20) };
    case "tomorrow-morning": return { from: at(tm, 7), to: at(tm, 11) };
    case "tomorrow-evening": return { from: at(tm, 18), to: at(tm, 22) };
  }
}

export type Verdict = "yes" | "no" | "mixed";

export async function truthOf(t: Truth, store: StoreV2, placeId: string): Promise<Verdict | null> {
  const p = store.places.find((x) => x.id === placeId);
  if (!p) return null;
  const cell = (await store.getCell(p.cell)) as Cell | null;
  if (!cell) return null;
  if (t.kind === "go_or_wait") {
    const book = new FactBook(store.now);
    await new ToolsV2(store, book, {}).run("advice", { place: p.id, from: store.now.toISOString(), to: new Date(store.now.getTime() + 3600_000).toISOString(), kind: "go_or_wait" });
    const d = [...book.decisions.values()].find((x) => x.type === "go_or_wait");
    return d ? (d.value === "go" ? "yes" : "no") : null; // yes = לצאת עכשיו
  }
  const w = relWindow(t.window, store.now);
  const hs = hoursIn(cell.hourly, w.from, w.to);
  if (!hs.length) return null;
  if (t.kind === "umbrella") return Math.max(...hs.map((h) => h.rainProb)) >= THRESHOLDS.umbrellaProb ? "yes" : "no";
  if (t.kind === "rain") return hs.some(isWetHour) ? "yes" : "no";
  const prof = ACTIVITY_PROFILES.find((x) => x.id === t.profile);
  if (!prof) return null;
  const v = judgeHours(hs, prof);
  const share = v.filter((x) => x.ok).length / v.length;
  return share >= 0.8 ? "yes" : share <= 0.35 ? "no" : "mixed";
}

const NO = /(לא צריך|אין צורך|לא צפוי|לא ירד|לא יורד|בלי מטרי|לא כדאי|לא מתאים|פחות מתאים|עדיף לוותר|עדיף לא|לא מומלץ|עדיף לחכות|כדאי לחכות|שווה לחכות|יבש)/;
const YES = /(כדאי|קחו|תיקחו|תקחו|^כן|כן[,.!]|צפוי גשם|גשם צפוי|ירד גשם|יורד גשם|מתאים|אפשר|מומלץ|לצאת עכשיו|יתייבש)/;

/** קוטביות גסה של השורה התחתונה (approx – השיפוט האנושי קובע) */
export function polarity(text: string, t: Truth): Verdict | null {
  const s = text.replace(/\s+/g, " ");
  if (t.kind === "go_or_wait") return /(לחכות|תחכו|המתינו)/.test(s) ? "no" : /(לצאת|צאו|אפשר)/.test(s) ? "yes" : null;
  if (/(חלקית|בחלק מה|רק ב|עד השעה|אחרי השעה|מ-\d|בין \d)/.test(s) && t.kind === "activity") return "mixed";
  if (NO.test(s)) return "no";
  if (YES.test(s)) return "yes";
  return null;
}
