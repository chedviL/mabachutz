/** spec 15.2 – אווירה לפי מזג האוויר והשעה המוצגים */
import type { Hour } from "@mabachutz/core/contracts";
import { ilParts } from "@mabachutz/core/time";

export type Atm = "morning" | "day" | "rain" | "hot" | "dust" | "evening" | "night";

export function atmosphere(ms: number, h: Hour | undefined): Atm {
  const hr = ilParts(new Date(ms)).hour;
  if (hr >= 20 || hr < 5) return "night";
  if (h && ["rain", "heavy-rain", "thunder", "light-rain", "drizzle"].includes(h.code) && h.rainProb >= 40) return "rain";
  if (h?.code === "dust") return "dust";
  if (h && h.feel >= 32) return "hot";
  if (hr >= 17) return "evening";
  if (hr < 9) return "morning";
  return "day";
}

export function applyAtmosphere(a: Atm): void {
  if (document.documentElement.dataset.atm !== a) document.documentElement.dataset.atm = a;
  const m = document.querySelector('meta[name="theme-color"]');
  m?.setAttribute("content", a === "night" ? "#0f1d36" : a === "rain" ? "#5d7288" : "#1d3557");
}
