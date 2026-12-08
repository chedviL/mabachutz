/**
 * צבעי המיילים – נגזרים מ-Design Tokens של האתר (apps/web/src/styles/tokens.css, כיוון Modern Living).
 * מיילים לא תומכים במשתני CSS ובערבוב צבעים, ולכן הערכים מחושבים מראש כאן. שינוי בטוקנים ← לעדכן גם כאן.
 */
export type Tone = "sunny" | "cloudy" | "rain" | "cold" | "hot" | "dust";

export const BASE = {
  ink: "#111316",
  soft: "#4f545b",
  faint: "#80858c",
  line: "#e1e3e5",
  surface: "#ffffff",
  surface2: "#f2f3f3",
  sky: "#eceef0",
  accent: "#1f2937",
  warn: { yellow: "#b08100", orange: "#c25a12", red: "#b3261e" },
  /** סולמות (tokens.css --ramp-*) */
  rampT: ["#5088c6", "#a2c7e6", "#f1ece1", "#f3b97f", "#e06a42"],
  rampR: ["#7cbcf7", "#2f7fe0", "#283fae"],
};

/** לכל אווירה: גוון רקע (tint), הדגשה (accent) ושלושה ערבובים מוכנים */
const TINT: Record<Tone, { tint: string; accent: string }> = {
  sunny: { tint: "#f5e3b4", accent: "#a8681a" },
  cloudy: { tint: "#c4cbd2", accent: "#4f6274" },
  rain: { tint: "#7e93a8", accent: "#2a5f8d" },
  cold: { tint: "#b3cde4", accent: "#2b6aa3" },
  hot: { tint: "#f2b88f", accent: "#a94b23" },
  dust: { tint: "#dcc296", accent: "#8a5f27" },
};

function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v * (1 - t) + y[i]! * t).toString(16).padStart(2, "0")).join("")}`;
}

export type Palette = {
  tone: Tone; tint: string; accent: string;
  /** רקע המעטפת – שמיים עם נגיעת אווירה */
  canvas: string;
  /** רצועת הכותרת העליונה */
  band: string;
  /** כרטיס רך בגוון האווירה */
  soft: string;
  /** קו הפרדה בגוון */
  softLine: string;
  /** הדגשה כהה מספיק לטקסט (AA על לבן) */
  accentInk: string;
};

export function palette(tone: Tone): Palette {
  const { tint, accent } = TINT[tone];
  return {
    tone, tint, accent,
    canvas: mix(BASE.sky, tint, 0.22),
    band: mix(tint, "#ffffff", 0.35),
    soft: mix("#ffffff", tint, 0.16),
    softLine: mix(BASE.line, tint, 0.35),
    accentInk: mix(accent, BASE.ink, 0.18),
  };
}

/** צבע לטמפרטורה – אותו סולם של שכבת הטמפרטורה במפה */
export function tempColor(t: number): string {
  const stops = [0, 10, 18, 26, 36];
  const r = BASE.rampT;
  if (t <= stops[0]!) return r[0]!;
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i]!) return mix(r[i - 1]!, r[i]!, (t - stops[i - 1]!) / (stops[i]! - stops[i - 1]!));
  }
  return r[r.length - 1]!;
}

export function rainColor(prob: number): string {
  const r = BASE.rampR;
  return prob < 50 ? mix("#ffffff", r[0]!, Math.max(0.25, prob / 50)) : mix(r[0]!, r[1]!, (prob - 50) / 50);
}

/** בגרש בודד בלבד – הערך נכנס לתוך style="..." */
export const FONT = "Rubik, Heebo, Assistant, 'Segoe UI', Arial, Helvetica, sans-serif";
