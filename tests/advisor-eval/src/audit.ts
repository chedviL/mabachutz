/**
 * בדיקת דיוק אמיתית (advisor-design 17.10): כל מספר בתשובה מול נתוני העולם,
 * בלי תלות במאמת של הגרסה הנבדקת. מסווג: ok · loose (קיים, אבל לא במדד/מקום/זמן המתאים) · unbacked.
 */
import { type Cell, type Observation, ilParts } from "@mabachutz/core";

export type NumCheck = { n: number; unit: string; status: "ok" | "loose" | "unbacked" };

type Pool = { temp: number[]; prob: number[]; wind: number[]; mm: number[]; any: number[] };
const empty = (): Pool => ({ temp: [], prob: [], wind: [], mm: [], any: [] });

function poolFrom(cells: Cell[], obs: Observation[], from: number, to: number): Pool {
  const p = empty();
  for (const c of cells) {
    for (const h of c.hourly) {
      const t = Date.parse(h.at);
      if (t < from || t > to) continue;
      p.temp.push(h.t, h.feel); p.prob.push(h.rainProb, h.rh); p.wind.push(h.wind); p.mm.push(h.rain);
    }
    const d0 = ilParts(new Date(from)).date, d1 = ilParts(new Date(to)).date;
    for (const d of c.daily) if (d.date >= d0 && d.date <= d1) { p.temp.push(d.min, d.max, d.feelMin, d.feelMax); p.prob.push(d.rainProb); p.wind.push(d.windMax); p.mm.push(d.rainSum); }
    if (c.derived.vsYesterday) p.temp.push(Math.abs(c.derived.vsYesterday.diffMax));
  }
  for (const o of obs) { if (o.t != null) p.temp.push(o.t); if (o.rh != null) p.prob.push(o.rh); if (o.wind != null) p.wind.push(o.wind); }
  p.any = [...p.temp, ...p.prob, ...p.wind, ...p.mm];
  return p;
}

const has = (xs: number[], n: number) => xs.some((v) => Math.abs(Math.abs(v) - n) <= 0.6);

/**
 * scope – תאי המקומות שעליהם התשובה מדברת, והטווח (±2 שעות). wide – כל התאים והטווח המלא (לזיהוי "loose").
 */
export function auditText(text: string, scope: { cells: Cell[]; obs: Observation[]; from: number; to: number }, wide: { cells: Cell[]; from: number; to: number }, allowed: number[]): NumCheck[] {
  const near = poolFrom(scope.cells, scope.obs, scope.from - 2 * 3600_000, scope.to + 2 * 3600_000);
  const far = poolFrom(wide.cells, [], wide.from, wide.to);
  const out: NumCheck[] = [];
  const clean = text.replace(/\b\d{1,2}:\d{2}\b/g, " ").replace(/(\d{1,2})[–-](\d{1,2})(?=\s*°)/g, "$1° $2");
  for (const m of clean.matchAll(/(-?\d+(?:\.\d+)?)\s*(°|%|קמ"ש|קמ״ש|מ"מ|מ״מ|mm|מעלות)?/g)) {
    const n = Math.abs(Number(m[1]));
    if (n === 0 || allowed.includes(n)) continue;
    const u = m[2] ?? "";
    const kind = /°|מעלות/.test(u) ? "temp" : u === "%" ? "prob" : /קמ/.test(u) ? "wind" : /מ"מ|מ״מ|mm/.test(u) ? "mm" : "any";
    const status = has(near[kind], n) ? "ok" : has(far.any, n) || has(near.any, n) ? "loose" : "unbacked";
    out.push({ n, unit: u, status });
  }
  return out;
}
