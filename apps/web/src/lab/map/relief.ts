/**
 * תבליט מקורב למעבדה – בלי אריחים חיצוניים (נטפרי).
 * מקור: גובה 273 תאי הרשת שלנו (0.1°) + נקודות עיגון לפסגות ולשקעים, באינטרפולציה,
 * ועליהם "פירוט" רועש עדין כדי שהתבליט ייראה כמו נוף ולא כמו כתמים.
 * הארץ "מורמת" מעל משטח ניטרלי (מסכה מטושטשת לפי קו המתאר) – מראה של פסל תבליט.
 * בשלב 1 יוחלף ב-DEM אמיתי מ-R2 (docs/architecture.md); זה לצורכי עיצוב בלבד.
 */
import maplibregl from "maplibre-gl";
import cells from "../data/relief.json";
import outline from "../data/outline.json";

type Pt = [number, number, number]; // lat, lon, elev

/** נקודות עיגון: פסגות, רכסים ושקעים שתאי 0.1° מחליקים */
const ANCHORS: Pt[] = [
  [33.33, 35.77, 1500], [33.27, 35.74, 1100], [33.1, 35.78, 900], [32.95, 35.75, 600], [32.8, 35.72, 350],
  [32.99, 35.41, 1150], [32.97, 35.5, 850], [33.05, 35.3, 700], [32.73, 35.05, 470], [32.62, 35.15, 350],
  [32.45, 35.42, 480], [32.82, 35.59, -210], [32.6, 35.56, -230], [32.3, 35.55, -270], [31.95, 35.5, -250],
  [31.75, 35.45, -350], [31.5, 35.47, -425], [31.2, 35.42, -400], [31.05, 35.38, -300], [30.6, 35.15, -50],
  [30.2, 35.08, 50], [29.8, 35.02, 80], [31.78, 35.22, 780], [31.55, 35.1, 950], [32.05, 35.2, 800],
  [32.25, 35.25, 700], [30.6, 34.78, 520], [30.56, 34.9, 950], [30.66, 34.66, 900], [30.85, 34.98, 600],
  [29.6, 34.92, 750], [29.75, 34.95, 650], [31.25, 34.8, 280], [30.95, 34.75, 420], [32.07, 34.78, 20],
  [32.5, 34.9, 30], [31.8, 34.65, 30], [31.4, 34.4, 60],
];

const LON0 = 34.0, LON1 = 36.2, LAT0 = 29.2, LAT1 = 33.6, RES = 0.01;
const W = Math.round((LON1 - LON0) / RES) + 1, H = Math.round((LAT1 - LAT0) / RES) + 1;
const BOUNDS = { LON0, LON1, LAT0, LAT1 };

let base: Float32Array | null = null; // גובה מוחלק × מסכה
let mask: Float32Array | null = null; // 0..1 יבשה
let water: Uint8Array | null = null;

function pip(poly: number[][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] as [number, number], [xj, yj] = poly[j] as [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function blur(a: Float32Array, r: number): Float32Array {
  const tmp = new Float32Array(a.length), out = new Float32Array(a.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < W) { s += a[y * W + xx]!; n++; } }
    tmp[y * W + x] = s / n;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < H) { s += tmp[yy * W + x]!; n++; } }
    out[y * W + x] = s / n;
  }
  return out;
}

function build(): void {
  if (base) return;
  const pts: Pt[] = [...(cells as Pt[]), ...ANCHORS];
  const land = outline.lonlat as number[][];
  const lakes = outline.water as number[][][];
  const m = new Float32Array(W * H);
  water = new Uint8Array(W * H);
  // IDW ברשת גסה (0.03°), ואז הגדלה בילינארית – חישוב חד־פעמי מהיר
  const C = 3, CW = Math.ceil(W / C) + 1, CH = Math.ceil(H / C) + 1;
  const ce = new Float32Array(CW * CH);
  for (let cy = 0; cy < CH; cy++) {
    const lat = LAT1 - cy * C * RES;
    for (let cx = 0; cx < CW; cx++) {
      const lon = LON0 + cx * C * RES;
      let sw = 0, sv = 0, best = 1e9, bestV = 0;
      for (const [pla, plo, pe] of pts) {
        const dy = pla - lat, dx = (plo - lon) * 0.85, d2 = dx * dx + dy * dy;
        if (d2 < best) { best = d2; bestV = pe; }
        if (d2 > 0.09) continue;
        const w = 1 / (d2 + 0.0004) ** 1.6;
        sw += w; sv += w * pe;
      }
      ce[cy * CW + cx] = sw > 0 ? sv / sw : bestV;
    }
  }
  const e = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const lat = LAT1 - y * RES, fy = y / C, y0 = Math.floor(fy), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const lon = LON0 + x * RES, i = y * W + x;
      const fx = x / C, x0 = Math.floor(fx), tx = fx - x0, k = y0 * CW + x0;
      const a0 = ce[k]! + (ce[k + 1]! - ce[k]!) * tx, a1 = ce[k + CW]! + (ce[k + CW + 1]! - ce[k + CW]!) * tx;
      e[i] = a0 + (a1 - a0) * ty;
      const inLand = pip(land, lon, lat);
      m[i] = inLand ? 1 : 0;
      if (inLand && lakes.some((l) => pip(l, lon, lat))) water[i] = 1;
    }
  }
  mask = blur(blur(m, 3), 2);
  base = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) base[i] = water[i] ? Math.min(e[i]!, -200) * mask[i]! : e[i]! * mask[i]!;
}

function bilinear(a: Float32Array, lat: number, lon: number): number {
  const fx = (lon - LON0) / RES, fy = (LAT1 - lat) / RES;
  if (fx < 0 || fy < 0 || fx >= W - 1 || fy >= H - 1) return 0;
  const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0;
  const i = y0 * W + x0;
  const a0 = a[i]! + (a[i + 1]! - a[i]!) * tx, a1 = a[i + W]! + (a[i + W + 1]! - a[i + W]!) * tx;
  return a0 + (a1 - a0) * ty;
}

/** גובה מוחלק (בלי פירוט) – לחישובי טמפרטורה */
export function elevAt(lat: number, lon: number): number { build(); return bilinear(base!, lat, lon); }
/** 0..1 – עד כמה הנקודה ביבשה */
export function landAt(lat: number, lon: number): number { build(); return bilinear(mask!, lat, lon); }
export { BOUNDS };

// ── רעש ערכי פשוט ודטרמיניסטי ───────────────────────────────────
function hash(i: number, j: number): number {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function noise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), tx = x - xi, ty = y - yi;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
export function fbm(x: number, y: number, oct = 3): number {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let o = 0; o < oct; o++) { s += a * noise(x * f, y * f); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
const ridged = (x: number, y: number) => {
  let s = 0, a = 0.55, f = 1;
  for (let o = 0; o < 4; o++) { s += a * (1 - Math.abs(noise(x * f, y * f) * 2 - 1)); a *= 0.5; f *= 2.1; }
  return s;
};

/** גובה מלא לאריח DEM – בסיס + פירוט */
function elevDetailed(lat: number, lon: number): number {
  const b = bilinear(base!, lat, lon);
  const m = bilinear(mask!, lat, lon);
  if (m < 0.01) return 0;
  const amp = 45 + 0.32 * Math.max(b, 0);
  return b + (ridged(lon * 22, lat * 22) - 0.55) * amp * m + (fbm(lon * 90, lat * 90, 2) - 0.5) * 25 * m;
}

// ── פרוטוקול DEM מקומי (terrarium) ─────────────────────────────
let registered = false;
export function registerDemProtocol(): void {
  if (registered) return;
  registered = true;
  maplibregl.addProtocol("labdem", async (params) => {
    build();
    const m = /labdem:\/\/(\d+)\/(\d+)\/(\d+)/.exec(params.url);
    if (!m) throw new Error("bad dem url");
    const z = Number(m[1]), tx = Number(m[2]), ty = Number(m[3]);
    const S = 256, n = 2 ** z;
    const cv = new OffscreenCanvas(S, S);
    const ctx = cv.getContext("2d")!;
    const img = ctx.createImageData(S, S);
    const lonW = (tx / n) * 360 - 180, lonE = ((tx + 1) / n) * 360 - 180;
    const latOf = (py: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + py / S)) / n))) * 180) / Math.PI;
    const latN = latOf(0), latS = latOf(S);
    const outside = lonE < LON0 || lonW > LON1 || latN < LAT0 || latS > LAT1;
    for (let py = 0; py < S; py++) {
      const lat = latOf(py + 0.5);
      for (let px = 0; px < S; px++) {
        const lon = lonW + ((px + 0.5) / S) * (lonE - lonW);
        const v = (outside ? 0 : elevDetailed(lat, lon)) + 32768;
        const k = (py * S + px) * 4;
        img.data[k] = Math.floor(v / 256);
        img.data[k + 1] = Math.floor(v) % 256;
        img.data[k + 2] = Math.floor((v - Math.floor(v)) * 256);
        img.data[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const blob = await cv.convertToBlob({ type: "image/png" });
    return { data: await blob.arrayBuffer() };
  });
}
