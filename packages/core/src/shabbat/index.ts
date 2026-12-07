import { HebrewCalendar, Location, type Event } from "@hebcal/core";
import type { ClosedWindow } from "../contracts/index.js";

/** spec 13 – מכניסה המוקדמת בארץ (חיפה/ירושלים 40 דק') עד היציאה המאוחרת (אילת) + 20 דק' */
const EARLY = [Location.lookup("Jerusalem")!, Location.lookup("Haifa")!];
const LATE = [Location.lookup("Eilat")!, Location.lookup("Jerusalem")!, Location.lookup("Haifa")!];
const MARGIN = 20 * 60_000;

function events(loc: Location, start: Date, end: Date): Event[] {
  return HebrewCalendar.calendar({ start, end, location: loc, candlelighting: true, il: true, noModern: true, noMinorFast: true, noRoshChodesh: true, noSpecialShabbat: true });
}

/** חלונות סגירה בטווח תאריכים, ממוינים וממוזגים (שבת צמודה לחג = חלון אחד) */
export function closedWindows(start: Date, end: Date): ClosedWindow[] {
  type Pt = { at: number; kind: "in" | "out"; name: string };
  const pts: Pt[] = [];
  for (const loc of new Set([...EARLY, ...LATE])) {
    for (const e of events(loc, start, end)) {
      const ev = e as Event & { eventTime?: Date };
      if (!ev.eventTime) continue;
      const desc = e.getDesc();
      if (desc === "Candle lighting") pts.push({ at: ev.eventTime.getTime(), kind: "in", name: "" });
      else if (desc === "Havdalah") pts.push({ at: ev.eventTime.getTime(), kind: "out", name: "" });
    }
  }
  pts.sort((a, b) => a.at - b.at);
  // קיבוץ: כל הדלקות הנרות בטווח 3 שעות = אותה כניסה; קחו את המוקדמת. הבדלות = את המאוחרת.
  const wins: ClosedWindow[] = [];
  let open: number | null = null, lastOut: number | null = null;
  for (const p of pts) {
    if (p.kind === "in") {
      if (open === null) open = p.at;
      else if (lastOut !== null && p.at > lastOut + 3 * 3600_000) {
        wins.push(mk(open, lastOut)); open = p.at; lastOut = null;
      }
    } else if (open !== null) lastOut = Math.max(lastOut ?? 0, p.at);
  }
  if (open !== null && lastOut !== null) wins.push(mk(open, lastOut));
  return wins;
}

function mk(from: number, to: number): ClosedWindow {
  const dur = to - from;
  return { from: new Date(from).toISOString(), to: new Date(to + MARGIN).toISOString(), kind: dur > 30 * 3600_000 ? "chag" : "shabbat" };
}

export { isClosed } from "../time/index.js";

const REF: [string, string, number, number][] = [
  ["Jerusalem", "ירושלים", 31.78, 35.22], ["Tel Aviv", "תל אביב", 32.08, 34.78], ["Haifa", "חיפה", 32.79, 34.99],
  ["Beer Sheva", "באר שבע", 31.25, 34.79], ["Eilat", "אילת", 29.56, 34.95],
];

/** זמני הכניסה והיציאה הקרובים בערים מייצגות – לכרטיס השבת (10.10) */
export function nextShabbatTimes(now: Date): { city: string; lat: number; lon: number; in: string; out: string }[] {
  const end = new Date(now.getTime() + 9 * 86400_000);
  const out: { city: string; lat: number; lon: number; in: string; out: string }[] = [];
  for (const [en, he, lat, lon] of REF) {
    const loc = Location.lookup(en);
    if (!loc) continue;
    const ev = events(loc, now, end) as (Event & { eventTime?: Date })[];
    const cin = ev.find((e) => e.getDesc() === "Candle lighting" && e.eventTime && e.eventTime > now);
    const hav = cin && ev.find((e) => e.getDesc() === "Havdalah" && e.eventTime! > cin.eventTime!);
    if (cin?.eventTime && hav?.eventTime) out.push({ city: he, lat, lon, in: cin.eventTime.toISOString(), out: hav.eventTime.toISOString() });
  }
  return out;
}
