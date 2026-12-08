/**
 * קישורים מהמייל חזרה לאתר – דרך מנגנון ההקשר הקיים (hash: p, t, l – state/hash-sync.ts).
 * שני פרמטרים נוספים: q = שאלה מוכנה בשדה היועץ (בלי שליחה אוטומטית – אין קריאת AI מפתיחת קישור),
 * m = סוג המייל, למונה מצטבר בלבד (בלי מזהה מנוי – 12א.8).
 */
import { cellCenter } from "@mabachutz/core";
import type { AnyMailKind, MailPlace } from "./contracts.js";

export type LinkOpts = { place?: MailPlace | { name: string; lat: number; lon: number } | undefined; at?: string | undefined; layer?: "rain" | "temperature" | "clouds" | undefined; q?: string | undefined; m: AnyMailKind };

export function placeCoords(p: MailPlace | { name: string; lat: number; lon: number }, known?: { lat: number; lon: number }): { lat: number; lon: number } {
  if ("lat" in p) return { lat: p.lat, lon: p.lon };
  return known ?? cellCenter(p.cell);
}

export function siteLink(base: string, o: LinkOpts, coords?: { lat: number; lon: number }): string {
  const h = new URLSearchParams();
  if (o.place) {
    const c = coords ?? placeCoords(o.place);
    h.set("p", `${c.lat.toFixed(3)},${c.lon.toFixed(3)},${o.place.name}`);
  }
  if (o.at) h.set("t", o.at);
  if (o.layer) h.set("l", o.layer);
  if (o.q) h.set("q", o.q);
  h.set("m", o.m);
  return `${base.replace(/\/$/, "")}/#${h.toString()}`;
}

/** דף הניהול (confirm / manage / unsubscribe) – באותו דומיין */
export const pageLink = (base: string, view: "confirm" | "manage" | "unsub", token: string) =>
  `${base.replace(/\/$/, "")}/mail.html#${view}=${encodeURIComponent(token)}`;
