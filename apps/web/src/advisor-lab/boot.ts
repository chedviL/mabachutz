/**
 * אתחול המעבדה – רץ לפני כל קוד אחר (main.tsx), רק בפיתוח.
 * 1. עולם מתוך ?world=  2. שעון מזויף שמתחיל בשעון העולם  3. אחסון נפרד לכל עולם (השיחה האמיתית לא נגעת)
 */
import { cellIdFor } from "@mabachutz/core/geo";
import { lab } from "../lib/lab-flags";

type WorldInfo = { id: string; label: string; description: string; clock: string };

const RealDate = Date;
function installClock(iso: string): void {
  const offset = RealDate.parse(iso) - RealDate.now();
  class LabDate extends RealDate {
    constructor(...a: unknown[]) {
      if (a.length === 0) super(RealDate.now() + offset);
      else super(...(a as [number]));
    }
    static override now(): number { return RealDate.now() + offset; }
  }
  globalThis.Date = LabDate as DateConstructor;
}

function isolateStorage(world: string): void {
  const P = Storage.prototype;
  const get = P.getItem, set = P.setItem, rem = P.removeItem;
  const k = (key: string) => (key.startsWith("mb.") && !key.startsWith("mb.lab") ? `lab.${world}.${key}` : key);
  P.getItem = function (key: string) { return get.call(this, k(key)); };
  P.setItem = function (key: string, v: string) { set.call(this, k(key), v); };
  P.removeItem = function (key: string) { rem.call(this, k(key)); };
}

const worlds: WorldInfo[] = await fetch("/lab-data/index.json").then((r) => (r.ok ? r.json() : []), () => []);
const want = new URLSearchParams(location.search).get("world");
const w = worlds.find((x) => x.id === want) ?? worlds[0];
if (!w) {
  console.warn("מעבדה: אין עולמות. הריצו npm run worlds");
} else {
  lab.world = w.id;
  installClock(w.clock);
  isolateStorage(w.id);
  // בית ברירת מחדל בעולם: ירושלים (התרחישים קובעים בעצמם)
  if (!localStorage.getItem("mb.home")) localStorage.setItem("mb.home", JSON.stringify({ id: "jerusalem", name: "ירושלים", lat: 31.778, lon: 35.225, cell: cellIdFor(31.778, 35.225) }));
  (window as unknown as { __lab: unknown }).__lab = { world: w, worlds };
}
