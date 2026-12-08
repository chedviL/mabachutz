/**
 * דוגמאות למיילים מתוך "עולם" נתונים (עולם בדיקה או הנתונים האמיתיים).
 * טהור – רץ גם בדפדפן (מעבדת המיילים) וגם ב-Node (preview, בדיקות, צילומי מסך).
 */
import { type Cell, type ClosedWindow, closedWindows, type Meta, type Place } from "@mabachutz/core";
import { chagNames, nextWindow } from "./calendar.js";
import { alertEvents, rankEvents, revisionEvents, weatherEvents, type WxEvent } from "./changes.js";
import { buildDaily, buildEvents, buildShabbat, buildVerify, buildWeekly, buildWelcome, type BuildInput, type PlaceWx } from "./content/build.js";
import type { EmailModel } from "./content/model.js";
import { DEFAULT_PREFS, type MailPlace, type MailPrefs } from "./contracts.js";
import { pageLink } from "./links.js";

export type WorldBundle = {
  id: string;
  label: string;
  now: Date;
  meta: Pick<Meta, "run" | "alerts">;
  places: Place[];
  cell(id: string): Cell | null;
  prev(id: string): Cell | null;
};

export type SampleOpts = {
  placeIds?: string[];
  name?: string | null;
  prefs?: MailPrefs;
  siteUrl?: string;
  /** הצגת אזהרה רשמית לדוגמה */
  demoAlert?: boolean;
};

export type Sample = { id: string; label: string; model: EmailModel; events?: WxEvent[] };

export const DEMO_ALERT = {
  id: "demo", title: "אזהרה לדוגמה: גשם עז והצפות", text: "בשעות הבוקר צפוי גשם עז בצפון ובמרכז, עם סכנה להצפות. (טקסט לדוגמה במעבדה בלבד – לא אזהרה אמיתית.)",
  level: "orange" as const, until: null, updated: new Date().toISOString(), source: "ims" as const, url: "https://ims.gov.il/he/warnings",
};

export function placesFor(w: WorldBundle, ids: string[]): PlaceWx[] {
  return ids.map((id) => w.places.find((p) => p.id === id)).filter((p): p is Place => !!p).map((p) => ({
    place: { id: p.id, name: p.name, cell: p.cell } satisfies MailPlace, cell: w.cell(p.cell), coords: { lat: p.lat, lon: p.lon },
  }));
}

export function inputFor(w: WorldBundle, o: SampleOpts = {}): BuildInput {
  const site = o.siteUrl ?? "https://mabachutz.web.app";
  return {
    now: w.now, siteUrl: site, name: o.name === undefined ? "רות" : o.name, prefs: o.prefs ?? DEFAULT_PREFS,
    places: placesFor(w, o.placeIds ?? ["jerusalem"]), run: w.meta.run,
    alerts: o.demoAlert ? [DEMO_ALERT] : w.meta.alerts,
    footer: { manage: pageLink(site, "manage", "demo-token"), unsub: pageLink(site, "unsub", "demo-token") },
  };
}

/** כל האירועים שהמנוע מזהה למקומות – ממוינים */
export function eventsFor(w: WorldBundle, input: BuildInput): WxEvent[] {
  const evs: WxEvent[] = [];
  for (const p of input.places) {
    if (!p.cell) continue;
    evs.push(...weatherEvents(p.cell, w.now), ...revisionEvents(p.cell, w.prev(p.place.cell), w.now));
  }
  evs.push(...alertEvents(input.alerts, input.places[0]?.place.cell ?? "", w.now));
  return rankEvents(evs, w.now);
}

/** חלון לדוגמה לחג: מבנה החלון האמיתי של החג הבא, מוזז לימים שיש להם נתונים בעולם */
export function demoChagWindow(w: WorldBundle): { window: ClosedWindow; label: { kind: "chag"; label: string; chag: string } } | null {
  const chag = closedWindows(w.now, new Date(w.now.getTime() + 400 * 86400_000)).find((x) => x.kind === "chag" && chagNames(x).length);
  const sh = nextWindow(w.now);
  if (!chag || !sh) return null;
  const name = chagNames(chag)[0]!;
  return { window: { ...sh, kind: "chag" }, label: { kind: "chag", label: name, chag: name } };
}

export function sampleSet(w: WorldBundle, o: SampleOpts = {}): Sample[] {
  const input = inputFor(w, o);
  const out: Sample[] = [];
  out.push({ id: "daily", label: "מה בחוץ היום", model: buildDaily(input) });
  out.push({ id: "daily-evening", label: "יומי – ערב קודם", model: buildDaily(input, { tomorrow: true }) });
  out.push({ id: "weekly", label: "מה בחוץ השבוע", model: buildWeekly(input) });
  const win = nextWindow(w.now);
  if (win && Date.parse(win.from) - w.now.getTime() < 8 * 86400_000) out.push({ id: "shabbat", label: "מה בחוץ בשבת", model: buildShabbat({ ...input }, win) });
  const chag = demoChagWindow(w);
  if (chag) out.push({ id: "chag", label: `מה בחוץ בחג (${chag.label.label})`, model: buildShabbat(input, chag.window, { label: chag.label }) });
  const evs = eventsFor(w, input);
  const changes = evs.filter((e) => e.family === "changes"), special = evs.filter((e) => e.family === "special");
  if (changes.length) out.push({ id: "changes", label: "משהו משתנה בחוץ", model: buildEvents(input, changes, "changes"), events: changes });
  if (special.length) out.push({ id: "special", label: "עדכון מיוחד", model: buildEvents(input, special, "special"), events: special });
  const sys = { now: w.now, siteUrl: input.siteUrl, name: input.name, places: input.places.map((p) => p.place), prefs: input.prefs, footer: null };
  out.push({ id: "verify", label: "אימות כתובת", model: buildVerify({ ...sys, url: pageLink(input.siteUrl, "confirm", "demo-token") }) });
  out.push({ id: "welcome", label: "ברוכים הבאים", model: buildWelcome({ ...sys, url: pageLink(input.siteUrl, "manage", "demo-token"), footer: input.footer }) });
  return out;
}
