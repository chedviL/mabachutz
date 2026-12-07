/**
 * (מקור: מעבדת העיצוב) קריאת טוקנים מחושבים מתוך ה-CSS – כדי שהמפה (WebGL) והקנבס ישתמשו באותם צבעים בדיוק.
 * color-mix מחושב בדפדפן, ולכן קוראים צבע "חי" דרך אלמנט בדיקה וקנבס של פיקסל אחד.
 */
export type RGBA = [number, number, number, number];

let cx: CanvasRenderingContext2D | null = null;
function normalize(css: string): RGBA {
  if (!cx) { const c = document.createElement("canvas"); c.width = c.height = 1; cx = c.getContext("2d", { willReadFrequently: true })!; }
  cx.clearRect(0, 0, 1, 1);
  cx.fillStyle = "#000"; cx.fillStyle = css;
  cx.fillRect(0, 0, 1, 1);
  const d = cx.getImageData(0, 0, 1, 1).data;
  return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
}

const probes = new WeakMap<HTMLElement, HTMLElement>();
export function color(root: HTMLElement, name: string): RGBA {
  let p = probes.get(root);
  if (!p) { p = document.createElement("i"); p.style.display = "none"; root.appendChild(p); probes.set(root, p); }
  p.style.color = `var(${name})`;
  return normalize(getComputedStyle(p).color);
}
export function num(root: HTMLElement, name: string, fallback: number): number {
  const v = parseFloat(getComputedStyle(root).getPropertyValue(name));
  return Number.isFinite(v) ? v : fallback;
}
export const hex = ([r, g, b]: RGBA) => `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
export const rgba = ([r, g, b, a]: RGBA, alpha = a) => `rgba(${r},${g},${b},${alpha})`;

/** ניגודיות WCAG */
function lum([r, g, b]: RGBA): number {
  const f = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** מערבב צבע שקוף מעל רקע (לבדיקת זכוכית) */
export function over(top: RGBA, bottom: RGBA): RGBA {
  const a = top[3];
  return [0, 1, 2].map((i) => Math.round(top[i]! * a + bottom[i]! * (1 - a))) as unknown as RGBA;
}
export function contrast(a: RGBA, b: RGBA): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

export type MapTokens = {
  land: RGBA; outside: RGBA; water: RGBA; shadow: RGBA; light: RGBA; coast: RGBA; sky: RGBA; horizon: RGBA;
  accent: RGBA; ink: RGBA; surface: RGBA;
  t: RGBA[]; r: RGBA[]; cloud: RGBA; dust: RGBA;
  relief: number; reliefShade: number; pitch: number;
};
export function mapTokens(root: HTMLElement): MapTokens {
  const c = (n: string) => color(root, n);
  return {
    land: c("--map-land"), outside: c("--map-outside"), water: c("--map-water"), shadow: c("--map-shadow"), light: c("--map-light"),
    coast: c("--map-coast"), sky: c("--map-sky"), horizon: c("--map-horizon"), accent: c("--accent"), ink: c("--ink"), surface: c("--surface"),
    t: ["--ramp-t1", "--ramp-t2", "--ramp-t3", "--ramp-t4", "--ramp-t5"].map(c),
    r: ["--ramp-r1", "--ramp-r2", "--ramp-r3"].map(c),
    cloud: c("--ramp-cloud"), dust: c("--ramp-dust"),
    relief: num(root, "--relief", 1.8), reliefShade: num(root, "--relief-shade", 0.45), pitch: num(root, "--pitch", 40),
  };
}
