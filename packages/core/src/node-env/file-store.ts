/** StoreV2 מעל תיקיית ריצה בדיסק (data/out/v1 או data/worlds/{id}/v1). Node בלבד – לא נטען ב-Worker. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Cell, Meta, Observation, Place, Scan, StoreV2 } from "../contracts/index.js";

const cache = new Map<string, Promise<unknown>>();
function json<T>(p: string, fresh: boolean): Promise<T | null> {
  if (fresh || !cache.has(p)) cache.set(p, readFile(p, "utf8").then((t: string) => JSON.parse(t), () => null));
  return cache.get(p) as Promise<T | null>;
}

/** fresh=true לנתונים אמיתיים שמתעדכנים; עולמות קפואים – מטמון */
export async function fileStore(dir: string, opts: { now?: Date; fresh?: boolean } = {}): Promise<StoreV2 & { meta: Meta }> {
  const fresh = opts.fresh ?? false;
  const meta = await json<Meta>(join(dir, "meta.json"), true);
  if (!meta) throw new Error(`אין meta.json ב-${dir}`);
  const places = (await json<Place[]>(join(dir, "places.json"), fresh)) ?? [];
  const okId = (id: string) => /^c_\d+_\d+$/.test(id);
  return {
    now: opts.now ?? new Date(),
    places,
    meta,
    getCell: (id) => (okId(id) ? json<Cell>(join(dir, "cells", `${id}.json`), fresh) : Promise.resolve(null)),
    getPrevCell: (id) => (okId(id) ? json<Cell>(join(dir, "prev-cells", `${id}.json`), fresh) : Promise.resolve(null)),
    obs: async () => (await json<Observation[]>(join(dir, "obs.json"), fresh)) ?? [],
    scan: () => json<Scan>(join(dir, "scan.json"), fresh),
  };
}
