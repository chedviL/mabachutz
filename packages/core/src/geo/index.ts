/** spec 16.3 – רשת התאים. החלטה: צעד 0.1° (docs/architecture.md, החלטה 7) */
export const GRID_STEP = 0.1;
export const ISRAEL_BBOX = [34.2, 29.45, 35.9, 33.35] as const; // [west, south, east, north]

const r = (n: number) => Math.round(n / GRID_STEP);

/** מזהה תא יציב: c_{lat*10}_{lon*10} */
export function cellIdFor(lat: number, lon: number): string {
  return `c_${r(lat)}_${r(lon)}`;
}

export function cellCenter(id: string): { lat: number; lon: number } {
  const m = /^c_(\d+)_(\d+)$/.exec(id);
  if (!m) throw new Error(`bad cell id ${id}`);
  return { lat: Number(m[1]) * GRID_STEP, lon: Number(m[2]) * GRID_STEP };
}

export function inBbox(lat: number, lon: number): boolean {
  const [w, s, e, n] = ISRAEL_BBOX;
  return lat >= s && lat <= n && lon >= w && lon <= e;
}

/** תיקון טמפרטורה לפי הפרש גובה (16.3): כ-0.65° לכל 100 מ' */
export function lapseCorrect(t: number, cellElev: number, pointElev: number): number {
  return t + ((cellElev - pointElev) * 0.65) / 100;
}

export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
