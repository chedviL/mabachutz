/** spec 7.5 – שאלות מוצעות דינמיות, בכללים דטרמיניסטיים (בלי AI) */
import type { Cell } from "@mabachutz/core/contracts";
import { ilParts } from "@mabachutz/core/time";
import { he } from "../i18n/he";

export function suggestions(cell: Cell | undefined, compareCount: number, nowMs = Date.now()): string[] {
  const { hour } = ilParts(new Date(nowMs));
  const wd = new Date(nowMs + 2 * 3600_000).getUTCDay();
  const out: string[] = [];
  if (compareCount >= 2) out.push(he.suggest.compare);
  if (cell?.derived.rainNext) out.push(he.suggest.rainEnd);
  out.push(hour >= 17 ? he.suggest.wearTomorrow : he.suggest.wear);
  if (wd === 4 || wd === 5) out.push(he.suggest.shabbat);
  if (!cell?.derived.rainNext) out.push(hour >= 17 ? he.suggest.tomorrowMorning : he.suggest.rain);
  out.push(he.suggest.walk, he.suggest.whereRain);
  return [...new Set(out)].slice(0, 3);
}

export function greeting(cell: Cell | undefined): string {
  if (!cell) return he.greeting.none;
  if (cell.derived.rainNext) return he.greeting.rain;
  const d = cell.daily[0];
  if (!d) return he.greeting.none;
  if (d.feelMin < 12) return he.greeting.cold;
  if (d.feelMax > 30) return he.greeting.hot;
  return he.greeting.nice;
}
