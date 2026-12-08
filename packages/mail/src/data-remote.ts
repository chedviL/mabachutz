/** קריאת נתוני התחזית מכתובת https (האתר המפורסם / R2) – טהור, רץ גם ב-Worker וגם ב-Node */
import type { Cell, Place } from "@mabachutz/core";
import type { DataAccess } from "./dispatch.js";

export function remoteData(base: string, fetcher: typeof fetch = fetch): DataAccess {
  const root = base.replace(/\/$/, "");
  const get = async <T>(p: string): Promise<T | null> => {
    try {
      const r = await fetcher(`${root}/${p}`, { headers: { accept: "application/json" } });
      return r.ok ? ((await r.json()) as T) : null;
    } catch { return null; }
  };
  const safe = (id: string) => /^c_\d+_\d+$/.test(id);
  return {
    meta: async () => (await get("meta.json")) ?? { run: new Date(0).toISOString(), alerts: [], closed: [] },
    places: async () => (await get<Place[]>("places.json")) ?? [],
    cell: (id) => (safe(id) ? get<Cell>(`cells/${id}.json`) : Promise.resolve(null)),
    // באתר הציבורי prev-cells לא מתפרסמים – ההשוואה נעשית מתמצית במסד (dispatch.ts → snapshotPrev)
    prevCell: (id) => (safe(id) ? get<Cell>(`prev-cells/${id}.json`) : Promise.resolve(null)),
  };
}
