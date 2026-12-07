/**
 * קו חוף מדויק לקו המתאר (data/sources/israel-outline.json) – מתוך אריחי הגובה שכבר הורדנו (data/tiles/terrain, z10 ≈ 150 מ').
 *   • חוף הים התיכון: הפיקסל היבשתי הראשון ממערב בכל שורה, רק ים שמחובר לים הפתוח.
 *   • הכנרת וים המלח: המשטח השטוח הנמוך ביותר בתיבה (פני האגם), שוליים מערביים ומזרחיים בכל שורה.
 * הגבולות היבשתיים נשארים כפי שהם בקובץ. הרצה: npx tsx data/tiles/build-coast.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

const ROOT = join(import.meta.dirname, "../..");
const Z = 10;
const TILES = join(ROOT, "data/tiles/terrain");

/** מפענח PNG מינימלי: RGB/RGBA 8 ביט, כל סוגי הסינון */
function decodePng(buf: Buffer): { w: number; h: number; ch: number; px: Uint8Array } {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), color = buf[25]!;
  const ch = color === 6 ? 4 : 3;
  const idat: Buffer[] = [];
  for (let o = 8; o < buf.length; ) {
    const len = buf.readUInt32BE(o), type = buf.toString("ascii", o + 4, o + 8);
    if (type === "IDAT") idat.push(buf.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * ch, px = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]!, src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch]! : 0, b = y ? px[dst - stride + x]! : 0, c = x >= ch && y ? px[dst - stride + x - ch]! : 0;
      const v = raw[src + x]!;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[dst + x] = (v + p) & 255;
    }
  }
  return { w, h, ch, px };
}

const tx = (lon: number) => ((lon + 180) / 360) * 2 ** Z;
const ty = (lat: number) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** Z; };
const lonOf = (x: number) => (x / 2 ** Z) * 360 - 180;
const latOf = (y: number) => { const n = Math.PI - (2 * Math.PI * y) / 2 ** Z; return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };

/** פסיפס גובה לתיבה – מחזיר גישה לפי פיקסל גלובלי */
function mosaic(w: number, s: number, e: number, n: number) {
  const x0 = Math.floor(tx(w) * 256), x1 = Math.ceil(tx(e) * 256), y0 = Math.floor(ty(n) * 256), y1 = Math.ceil(ty(s) * 256);
  const W = x1 - x0, H = y1 - y0, el = new Float32Array(W * H).fill(Number.NaN);
  for (let TX = Math.floor(x0 / 256); TX <= Math.floor((x1 - 1) / 256); TX++) for (let TY = Math.floor(y0 / 256); TY <= Math.floor((y1 - 1) / 256); TY++) {
    let img;
    try { img = decodePng(readFileSync(join(TILES, String(Z), String(TX), `${TY}.png`))); } catch { continue; }
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const gx = TX * 256 + x - x0, gy = TY * 256 + y - y0;
      if (gx < 0 || gy < 0 || gx >= W || gy >= H) continue;
      const k = (y * 256 + x) * img.ch;
      el[gy * W + gx] = img.px[k]! * 256 + img.px[k + 1]! + img.px[k + 2]! / 256 - 32768;
    }
  }
  return { W, H, el, lon: (gx: number) => lonOf((x0 + gx + 0.5) / 256), lat: (gy: number) => latOf((y0 + gy + 0.5) / 256) };
}

/** הצפה מנקודות התחלה דרך פיקסלים שמקיימים תנאי */
function flood(W: number, H: number, ok: (i: number) => boolean, seeds: number[]): Uint8Array {
  const m = new Uint8Array(W * H), st = seeds.filter(ok);
  for (const s of st) m[s] = 1;
  while (st.length) {
    const i = st.pop()!, x = i % W, y = (i - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const j = yy * W + xx;
      if (!m[j] && ok(j)) { m[j] = 1; st.push(j); }
    }
  }
  return m;
}

/** פישוט דאגלס־פוקר (במעלות) */
function simplify(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0]!, pts[pts.length - 1]!];
  let best = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]!, dx = b[0] - a[0], dy = b[1] - a[1];
    const d = Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / (Math.hypot(dx, dy) || 1);
    if (d > best) { best = d; idx = i; }
  }
  if (best <= eps) return [a, b];
  return [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)];
}
/** טבעת סגורה: מפשטים כל חצי בנפרד */
const simplifyRing = (r: [number, number][], eps: number) => { const m = r.length >> 1; return [...simplify(r.slice(0, m + 1), eps).slice(0, -1), ...simplify(r.slice(m), eps)]; };
const r4 = (p: [number, number]): [number, number] => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4];

// ── חוף הים התיכון ──
function mediterranean(latN: number, latS: number): [number, number][] {
  const M = mosaic(33.6, latS - 0.05, 35.6, latN + 0.05);
  const seeds: number[] = [];
  for (let y = 0; y < M.H; y++) seeds.push(y * M.W);
  const sea = flood(M.W, M.H, (i) => !(M.el[i]! > 0.5), seeds);
  const pts: [number, number][] = [];
  for (let y = 0; y < M.H; y++) {
    const lat = M.lat(y);
    if (lat > latN || lat < latS) continue;
    for (let x = 0; x < M.W - 3; x++) if (!sea[y * M.W + x] && !sea[y * M.W + x + 1] && !sea[y * M.W + x + 2]) { pts.push([M.lon(x) - 0.0007, lat]); break; }
  }
  return pts; // מצפון לדרום
}

// ── אגם: קו המתאר בגובה פני האגם (בנתונים יש גם עומק – לכן לפי גובה פני המים, לא לפי המינימום) ──
function lake(box: [number, number, number, number], center: [number, number], level: number): [number, number][] {
  const M = mosaic(...box);
  const cx = Math.round(((center[0] - box[0]) / (box[2] - box[0])) * M.W);
  let cy = 0;
  for (let y = 0; y < M.H; y++) if (M.lat(y) <= center[1]) { cy = y; break; }
  const m = flood(M.W, M.H, (i) => M.el[i]! <= level, [cy * M.W + cx]);
  if (process.env.DBG) console.log(box, "center el", M.el[cy * M.W + cx], "filled", m.reduce((a, b) => a + b, 0));
  const west: [number, number][] = [], east: [number, number][] = [];
  for (let y = 0; y < M.H; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < M.W; x++) if (m[y * M.W + x]) { if (a < 0) a = x; b = x; }
    if (a >= 0 && b - a >= 2) { west.push([M.lon(a), M.lat(y)]); east.push([M.lon(b), M.lat(y)]); }
  }
  const ring = [...west, ...east.reverse()];
  return [...ring, ring[0]!];
}

const SRC = join(ROOT, "data/sources/israel-outline.json");
const src = JSON.parse(readFileSync(SRC, "utf8")) as { note: string; lonlat: [number, number][]; water: [number, number][][]; coarse?: { lonlat: [number, number][]; water: [number, number][][] } };
const coarse = src.coarse ?? { lonlat: src.lonlat, water: src.water };

// ראש הנקרה ← גבול רצועת עזה (נקודות 0 ו-19 בקו המקורב)
const N = coarse.lonlat[0]!, S = coarse.lonlat[19]!;
const coast = simplify(mediterranean(N[1], S[1]), 0.0012).map(r4);
const rest = coarse.lonlat.slice(20, -1);
const lonlat = [N, ...coast.filter((p) => p[1] < N[1] - 0.003 && p[1] > S[1] + 0.003), S, ...rest, N];

// הים התיכון כפוליגון (גם מול לבנון ועזה – כדי שהים ייראה ים בכל המסגרת)
const seaCoast = simplify(mediterranean(33.5, 31.0).filter((p) => !(p[1] > 32 && p[0] < 34.75)), 0.0015).map(r4); // בלי פיקסלים תועים בקצה הנתונים
const sea: [number, number][] = [[30, seaCoast[0]![1]], ...seaCoast, [30, seaCoast[seaCoast.length - 1]![1]], [30, seaCoast[0]![1]]];

const kinneret = simplifyRing(lake([35.48, 32.68, 35.7, 32.92], [35.59, 32.81], -210), 0.0012).map(r4);
const deadSea = simplifyRing(lake([35.33, 31.0, 35.62, 31.8], [35.5, 31.55], -411), 0.0015).map(r4);

writeFileSync(SRC, JSON.stringify({
  note: "קו מתאר: גבולות יבשתיים מקורבים (ידני); חוף הים התיכון, הכנרת וים המלח – מנתוני גובה (data/tiles/build-coast.ts). coarse – המקור הידני.",
  lonlat, water: [kinneret, deadSea], sea, coarse,
}));
console.log(`outline: ${coarse.lonlat.length} → ${lonlat.length} points · kinneret ${kinneret.length} · dead sea ${deadSea.length}`);
