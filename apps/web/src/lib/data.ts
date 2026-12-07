/** "סטטי קודם" (כלל 5): כל המבט הראשון מקבצים סטטיים בלבד – בלי שרת ובלי AI */
import type { Cell, Meta, Place } from "@mabachutz/core/contracts";
import { useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import { dataBase } from "./lab-flags";

export type Grid = { step: number; times: string[]; cells: string[]; t: (number | null)[][]; rain: (number | null)[][]; cloud: (number | null)[][] };
export type Outline = { lonlat: [number, number][]; water: [number, number][][] };
export type ShabbatTimes = { city: string; lat: number; lon: number; in: string; out: string };
export type MetaX = Meta & { shabbat?: ShabbatTimes[] };

type D = { meta: MetaX | null; places: Place[]; grid: Grid | null; outline: Outline | null; error: boolean };
export const useData = create<D>(() => ({ meta: null, places: [], grid: null, outline: null, error: false }));

async function j<T>(p: string): Promise<T> {
  const r = await fetch(dataBase() + p);
  if (!r.ok) throw new Error(`${r.status} ${p}`);
  return r.json() as Promise<T>;
}

export async function loadStatic(): Promise<void> {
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

export function useCell(id: string | null | undefined) {
  const run = useData((s) => s.meta?.run);
  return useQuery({
    queryKey: ["cell", id, run],
    queryFn: () => j<Cell>(`cells/${id}.json?r=${encodeURIComponent(run ?? "")}`),
    enabled: !!id && !!run,
    staleTime: 15 * 60_000,
    retry: 2,
  });
}
