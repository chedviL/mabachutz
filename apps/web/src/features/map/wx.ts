/**
 * שכבות מזג אוויר – אבטיפוס: רשת התאים מצוירת לקנבס קטן ומוצגת כתמונה עם החלקה (linear resampling),
 * עם אינטרפולציה בין שעות. בשלב 2 – טקסטורת "סרט" + shader (docs/architecture.md החלטה 8).
 */
import type { Grid } from "../../lib/data";
import type { Layer } from "../../state/store";

export type Extent = { lat0: number; lat1: number; lon0: number; lon1: number; w: number; h: number; pos: [number, number][] };

export function gridExtent(g: Grid): Extent {
  const ij = g.cells.map((id) => { const m = /^c_(\d+)_(\d+)$/.exec(id)!; return [Number(m[1]), Number(m[2])] as [number, number]; });
  const lat0 = Math.min(...ij.map((x) => x[0])), lat1 = Math.max(...ij.map((x) => x[0]));
  const lon0 = Math.min(...ij.map((x) => x[1])), lon1 = Math.max(...ij.map((x) => x[1]));
  return { lat0, lat1, lon0, lon1, w: lon1 - lon0 + 1, h: lat1 - lat0 + 1, pos: ij.map(([la, lo]) => [lo - lon0, lat1 - la]) };
}

export function imageCoords(e: Extent, step: number): [[number, number], [number, number], [number, number], [number, number]] {
  const W = (e.lon0 - 0.5) * step, E = (e.lon1 + 0.5) * step, N = (e.lat1 + 0.5) * step, S = (e.lat0 - 0.5) * step;
  return [[W, N], [E, N], [E, S], [W, S]];
}

const series = (g: Grid, l: Layer) => (l === "rain" ? g.rain : l === "clouds" ? g.cloud : g.t);

/** ערך בזמן שבר (אינטרפולציה ליניארית בין שעות) */
export function valueAt(g: Grid, l: Layer, cell: number, ms: number): number | null {
  const arr = series(g, l)[cell];
  if (!arr) return null;
  const f = (ms - Date.parse(g.times[0]!)) / 3600_000;
  const i = Math.max(0, Math.min(arr.length - 1, Math.floor(f)));
  const a = arr[i], b = arr[Math.min(arr.length - 1, i + 1)];
  if (a == null) return b ?? null;
  if (b == null) return a;
  return a + (b - a) * Math.min(1, Math.max(0, f - i));
}

type RGBA = [number, number, number, number];
const lerpStops = (stops: [number, RGBA][], v: number): RGBA => {
  if (v <= stops[0]![0]) return stops[0]![1];
  for (let i = 1; i < stops.length; i++) {
    const [x1, c1] = stops[i]!, [x0, c0] = stops[i - 1]!;
    if (v <= x1) { const t = (v - x0) / (x1 - x0); return c0.map((c, k) => c + (c1[k]! - c) * t) as RGBA; }
  }
  return stops[stops.length - 1]![1];
};
const TEMP: [number, RGBA][] = [[-2, [74, 86, 170, 170]], [6, [82, 140, 205, 160]], [12, [140, 196, 222, 150]], [17, [238, 226, 170, 150]], [22, [246, 196, 112, 160]], [28, [238, 134, 72, 170]], [34, [214, 70, 52, 180]], [42, [150, 30, 60, 190]]];
const RAIN: [number, RGBA][] = [[0, [90, 150, 230, 0]], [0.08, [90, 150, 230, 0]], [0.2, [110, 170, 240, 120]], [1, [55, 115, 215, 175]], [3, [40, 70, 180, 205]], [8, [110, 50, 170, 220]]];
const CLOUD: [number, RGBA][] = [[0, [250, 252, 255, 0]], [25, [250, 252, 255, 20]], [60, [240, 244, 250, 130]], [100, [225, 230, 238, 200]]];

export const colorFor = (l: Layer, v: number): RGBA => lerpStops(l === "rain" ? RAIN : l === "clouds" ? CLOUD : TEMP, v);

export function legendGradient(l: Layer): string {
  const stops = l === "rain" ? RAIN.slice(2) : l === "clouds" ? CLOUD.slice(1) : TEMP;
  return `linear-gradient(to left, ${stops.map(([, c]) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0.35, c[3] / 255)})`).join(",")})`;
}

/** מצייר את השכבה לזמן נתון. שתי הרחבות (dilate) לשוליים כדי שהמסכה תחתוך נקי בקו החוף */
export function renderLayer(canvas: HTMLCanvasElement, g: Grid, e: Extent, l: Layer, ms: number): void {
  canvas.width = e.w; canvas.height = e.h;
  const vals = new Float32Array(e.w * e.h).fill(Number.NaN);
  g.cells.forEach((_, i) => { const v = valueAt(g, l, i, ms); const [x, y] = e.pos[i]!; if (v != null) vals[y * e.w + x] = v; });
  for (let pass = 0; pass < 2; pass++) {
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
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(e.w, e.h);
  for (let k = 0; k < vals.length; k++) {
    const v = vals[k]!;
    if (Number.isNaN(v)) continue;
    const c = colorFor(l, v);
    img.data.set([c[0], c[1], c[2], c[3]], k * 4);
  }
  ctx.putImageData(img, 0, 0);
}
