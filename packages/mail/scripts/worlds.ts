/** טעינת עולם בדיקה (data/worlds) או הנתונים האמיתיים (data/out) מהדיסק – לכלים ולבדיקות ב-Node */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Cell } from "@mabachutz/core";
import type { WorldBundle } from "../src/samples.js";

export const WORLD_IDS = ["rainy-winter", "sharav", "windy", "pleasant", "dusty", "thursday-shabbat"];

export function loadWorld(root: string, id: string): WorldBundle | null {
  const dir = id === "real" ? join(root, "data/out/v1") : join(root, "data/worlds", id, "v1");
  if (!existsSync(join(dir, "meta.json"))) return null;
  const json = (p: string) => JSON.parse(readFileSync(join(dir, p), "utf8"));
  const index = id === "real" ? [] : (JSON.parse(readFileSync(join(root, "data/worlds/index.json"), "utf8")) as { id: string; label: string; clock: string }[]);
  const def = index.find((x) => x.id === id);
  const meta = json("meta.json");
  const read = (sub: string) => (cid: string): Cell | null => {
    const p = join(dir, sub, `${cid}.json`);
    return /^c_\d+_\d+$/.test(cid) && existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
  };
  return { id, label: def?.label ?? "נתונים אמיתיים", now: new Date(def?.clock ?? Date.now()), meta, places: json("places.json"), cell: read("cells"), prev: read("prev-cells") };
}
