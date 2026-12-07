/** "סטטי קודם" (כלל 5): כל המבט הראשון מקבצים סטטיים בלבד – בלי שרת ובלי AI */
import type { Cell, Meta, Place, Scan } from "@mabachutz/core/contracts";
import { useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import { dataBase } from "./lab-flags";

export type Grid = { step: number; times: string[]; cells: string[]; t: (number | null)[][]; rain: (number | null)[][]; cloud: (number | null)[][] };
export type Outline = { lonlat: [number, number][]; water: [number, number][][]; sea?: [number, number][] };
export type ShabbatTimes = { city: string; lat: number; lon: number; in: string; out: string };
export type MetaX = Meta;
/** תצורה בזמן ריצה (config.json ליד האתר): כתובת שרת היועץ, אם קיים */
export type RuntimeConfig = { apiBase?: string | null };

type D = { meta: MetaX | null; places: Place[]; grid: Grid | null; outline: Outline | null; error: boolean; config: RuntimeConfig };
export const useData = create<D>(() => ({ meta: null, places: [], grid: null, outline: null, error: false, config: {} }));

async function j<T>(p: string, base = dataBase()): Promise<T> {
  const r = await fetch(base + p);
  if (!r.ok) throw new Error(`${r.status} ${p}`);
  return r.json() as Promise<T>;
}

export async function loadStatic(): Promise<void> {
  useData.setState({ error: false });
  j<RuntimeConfig>(`config.json?_=${Date.now()}`, import.meta.env.BASE_URL).then((config) => useData.setState({ config })).catch(() => {});
  try {
    const [meta, places] = await Promise.all([j<MetaX>(`meta.json?_=${Date.now()}`), j<Place[]>("places.json")]);
    useData.setState({ meta, places });
    const v = encodeURIComponent(meta.run);
    j<Outline>("outline.json").then((outline) => useData.setState({ outline })).catch(() => {});
    j<Grid>(`grid.json?r=${v}`).then((grid) => useData.setState({ grid })).catch(() => {});
  } catch {
    useData.setState({ error: true });
  }
}

const cellCache = new Map<string, Promise<Cell | null>>();
/** קובץ תא – משותף לחלון המקום וליועץ שבדפדפן */
export function fetchCell(id: string): Promise<Cell | null> {
  const run = useData.getState().meta?.run ?? "";
  const key = `${id}|${run}`;
  let p = cellCache.get(key);
  if (!p) {
    p = j<Cell>(`cells/${id}.json?r=${encodeURIComponent(run)}`).catch(() => { cellCache.delete(key); return null; });
    cellCache.set(key, p);
  }
  return p;
}

let scanP: Promise<Scan | null> | null = null;
export function fetchScan(): Promise<Scan | null> {
  const run = useData.getState().meta?.run ?? "";
  scanP ??= j<Scan>(`scan.json?r=${encodeURIComponent(run)}`).catch(() => { scanP = null; return null; });
  return scanP;
}

export function useCell(id: string | null | undefined) {
  const run = useData((s) => s.meta?.run);
  return useQuery({
    queryKey: ["cell", id, run],
    queryFn: async () => { const c = await fetchCell(id!); if (!c) throw new Error("cell"); return c; },
    enabled: !!id && !!run,
    staleTime: 15 * 60_000,
    retry: 2,
  });
}
