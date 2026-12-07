/** מצב המעבדה – נשמר בכתובת (#) כדי שאפשר יהיה לחזור לשילוב ולשתף אותו */
import { create } from "zustand";

export type Dir = "soft" | "earth" | "living";
export type Wx = "sunny" | "cloudy" | "rain" | "cold" | "hot" | "dust";
export type Tod = "morning" | "noon" | "evening" | "night";
export type Season = "winter" | "spring" | "summer" | "autumn";
export type Screen = "entry" | "place" | "short" | "rich" | "marks" | "loading";
export type Device = "desktop" | "phone";
export type View = "scene" | "gallery" | "tokens";
export type LayerId = "rain" | "temperature" | "clouds" | "wind" | "dust";
export type PlaceSel = { name: string; lat: number; lon: number };

export const DIRS: Dir[] = ["soft", "earth", "living"];
export const WXS: Wx[] = ["sunny", "cloudy", "rain", "cold", "hot", "dust"];
export const TODS: Tod[] = ["morning", "noon", "evening", "night"];
export const SEASONS: Season[] = ["winter", "spring", "summer", "autumn"];
export const SCREENS: Screen[] = ["entry", "place", "short", "rich", "marks", "loading"];

/** השעה "עכשיו" בכל מצב שעה */
export const NOW_HOUR: Record<Tod, number> = { morning: 8, noon: 13, evening: 18, night: 22 };
/** טווח ציר הזמן בשעות ביחס לעכשיו (spec 8.5) */
export const RANGE = { from: -24, to: 96 } as const;

export function todOfHour(h: number): Tod {
  const x = ((h % 24) + 24) % 24;
  if (x >= 20 || x < 5) return "night";
  if (x < 10) return "morning";
  if (x < 17) return "noon";
  return "evening";
}

/** ברירת מחדל לשכבה לפי מצב היום (spec 8.4) */
export function defaultLayer(wx: Wx): LayerId {
  return wx === "rain" ? "rain" : wx === "dust" ? "dust" : wx === "cloudy" ? "clouds" : "temperature";
}

type S = {
  dir: Dir; wx: Wx; tod: Tod; season: Season;
  screen: Screen; device: Device; view: View;
  layer: LayerId; offset: number; playing: boolean; followTime: boolean;
  place: PlaceSel; chrome: boolean; sheet: 0 | 1 | 2;
  set: (p: Partial<S>) => void;
};

export const JERUSALEM: PlaceSel = { name: "ירושלים", lat: 31.778, lon: 35.225 };

export const useLab = create<S>((set) => ({
  dir: "soft", wx: "rain", tod: "noon", season: "winter",
  screen: "entry", device: "desktop", view: "scene",
  layer: "rain", offset: 0, playing: false, followTime: true,
  place: JERUSALEM, chrome: true, sheet: 1,
  set: (p) => set(p),
}));

/** השעה המוצגת (שעון 24, יכולה לחרוג מעבר ליום) */
export const shownHour = (s: { tod: Tod; offset: number }) => NOW_HOUR[s.tod] + s.offset;
/** האווירה בפועל – לפי ציר הזמן אם המעקב פעיל */
export const effectiveTod = (s: { tod: Tod; offset: number; followTime: boolean }) =>
  s.followTime ? todOfHour(shownHour(s)) : s.tod;

// ── סנכרון עם הכתובת ─────────────────────────────────────────────
const KEYS = ["dir", "wx", "tod", "season", "screen", "device", "view", "layer"] as const;
export function readHash(): void {
  const q = new URLSearchParams(location.hash.slice(1));
  const p: Partial<S> = {};
  for (const k of KEYS) { const v = q.get(k); if (v) (p as Record<string, string>)[k] = v; }
  if (p.wx && !p.layer) p.layer = defaultLayer(p.wx);
  if (Object.keys(p).length) useLab.setState(p);
}
export function startHashSync(): void {
  useLab.subscribe((s) => {
    const q = new URLSearchParams();
    for (const k of KEYS) q.set(k, String(s[k]));
    const h = `#${q.toString()}`;
    if (location.hash !== h) history.replaceState(null, "", h);
  });
}
