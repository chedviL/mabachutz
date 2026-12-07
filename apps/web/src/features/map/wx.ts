/**
 * שכבות מזג אוויר: רשת התאים (0.1°) מוגדלת בדגימה בי־ליניארית לקנבס ומוצגת כתמונה מעל היבשה.
 * הצבעים – מסולמות הטוקנים (--ramp-*), כך שהמפה והממשק מדברים באותה שפה.
 * הזמן – חיפוש בזמנים האמיתיים של הרשת (שעתי עד 72 שעות, אחר כך כל 3 שעות) ואינטרפולציה ביניהם.
 */
import type { Grid } from "../../lib/data";
import type { MapTokens, RGBA } from "../../lib/tokens";
import type { Layer } from "../../state/store";

export type Extent = { lat0: number; lat1: number; lon0: number; lon1: number; w: number; h: number; pos: [number, number][] };
const UP = 6; // הגדלה

export function gridExtent(g: Grid): Extent {
  const ij = g.cells.map((id) => { const m = /^c_(\d+)_(\d+)$/.exec(id)!; return [Number(m[1]), Number(m[2])] as [number, number]; });
  const lat0 = Math.min(...ij.map((x) => x[0])), lat1 = Math.max(...ij.map((x) => x[0]));
  const lon0 = Math.min(...ij.map((x) => x[1])), lon1 = Math.max(...ij.map((x) => x[1]));
  return { lat0, lat1, lon0, lon1, w: lon1 - lon0 + 1, h: lat1 - lat0 + 1, pos: ij.map(([la, lo]) => [lo - lon0, lat1 - la]) };
}

/** פינות התמונה: מרכזי התאים הקיצוניים (הדגימה הבי־ליניארית מתחילה ונגמרת במרכזים) */
export function imageCoords(e: Extent, step: number): [[number, number], [number, number], [number, number], [number, number]] {
  const W = e.lon0 * step, E = e.lon1 * step, N = e.lat1 * step, S = e.lat0 * step;
  return [[W, N], [E, N], [E, S], [W, S]];
}

const series = (g: Grid, l: Layer) => (l === "rain" ? g.rain : l === "clouds" ? g.cloud : g.t);

const timesCache = new WeakMap<Grid, number[]>();
function timesOf(g: Grid): number[] {
  let t = timesCache.get(g);
  if (!t) { t = g.times.map((x) => Date.parse(x)); timesCache.set(g, t); }
  return t;
}
/** אינדקס ושבר בין שני זמנים סמוכים */
export function timeFrac(g: Grid, ms: number): [number, number, number] {
  const ts = timesOf(g);
  if (ms <= ts[0]!) return [0, 0, 0];
  const n = ts.length - 1;
  if (ms >= ts[n]!) return [n, n, 0];
  let lo = 0, hi = n;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m]! <= ms) lo = m; else hi = m; }
  return [lo, hi, (ms - ts[lo]!) / (ts[hi]! - ts[lo]!)];
}

export function valueAt(g: Grid, l: Layer, cell: number, ms: number): number | null {
  const arr = series(g, l)[cell];
  if (!arr) return null;
  const [i, j, f] = timeFrac(g, ms);
  const a = arr[i], b = arr[j];
  if (a == null) return b ?? null;
  if (b == null) return a;
  return a + (b - a) * f;
}

const mix = (a: RGBA, b: RGBA, f: number): RGBA => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, 1];
function ramp(stops: RGBA[], at: number[], v: number): RGBA {
  if (v <= at[0]!) return stops[0]!;
  for (let i = 1; i < at.length; i++) if (v <= at[i]!) return mix(stops[i - 1]!, stops[i]!, (v - at[i - 1]!) / (at[i]! - at[i - 1]!));
  return stops[stops.length - 1]!;
}

function colorOf(l: Layer, v: number, tk: MapTokens): [RGBA, number] | null {
  if (l === "temperature") return [ramp(tk.t, [2, 11, 19, 27, 35], v), 0.6];
  if (l === "rain") {
    if (v < 0.05) return null;
    return [ramp(tk.r, [0.1, 0.9, 2.4], v), Math.min(0.88, 0.25 + v * 0.3)];
  }
  const a = Math.max(0, (v / 100 - 0.15) / 0.85) * 0.78;
  return a > 0.01 ? [tk.cloud, a] : null;
}

/** מצייר את השכבה לזמן נתון לקנבס (UP× הגדלה בי־ליניארית). תאים חסרים (ים) מתמלאים מהשכנים כדי שהחוף ייחתך נקי במסכה */
export function renderLayer(canvas: HTMLCanvasElement, g: Grid, e: Extent, l: Layer, ms: number, tk: MapTokens): void {
  const vals = new Float32Array(e.w * e.h).fill(Number.NaN);
  g.cells.forEach((_, i) => { const v = valueAt(g, l, i, ms); const [x, y] = e.pos[i]!; if (v != null) vals[y * e.w + x] = v; });
  for (let pass = 0; pass < 3; pass++) {
    const src = vals.slice();
    for (let y = 0; y < e.h; y++) for (let x = 0; x < e.w; x++) {
      if (!Number.isNaN(src[y * e.w + x]!)) continue;
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= e.w || yy >= e.h) continue;
        const v = src[yy * e.w + xx]!;
        if (!Number.isNaN(v)) { s += v; n++; }
      }
      if (n) vals[y * e.w + x] = s / n;
    }
  }
  const W = (e.w - 1) * UP + 1, H = (e.h - 1) * UP + 1;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(W, H);
  const at = (x: number, y: number) => vals[Math.min(e.h - 1, y) * e.w + Math.min(e.w - 1, x)]!;
  for (let py = 0; py < H; py++) {
    const gy = py / UP, y0 = Math.floor(gy), fy = gy - y0;
    for (let px = 0; px < W; px++) {
      const gx = px / UP, x0 = Math.floor(gx), fx = gx - x0;
      const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
      let s = 0, wsum = 0;
      const add = (v: number, w: number) => { if (!Number.isNaN(v) && w > 0) { s += v * w; wsum += w; } };
      add(a, (1 - fx) * (1 - fy)); add(b, fx * (1 - fy)); add(c, (1 - fx) * fy); add(d, fx * fy);
      if (!wsum) continue;
      const col = colorOf(l, s / wsum, tk);
      if (!col) continue;
      const k = (py * W + px) * 4;
      img.data[k] = col[0][0]; img.data[k + 1] = col[0][1]; img.data[k + 2] = col[0][2]; img.data[k + 3] = Math.round(col[1] * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
}
