/** npm run worlds [id…] – כותב את עולמות הבדיקה ל-data/worlds/{id}/v1 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeRun } from "../build.js";
import { WORLDS, generateWorld, loadSources, worldIndex } from "./index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const OUT = join(ROOT, "data/worlds");
const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const src = await loadSources(ROOT);
await mkdir(OUT, { recursive: true });
for (const def of WORLDS.filter((w) => !only.length || only.includes(w.id))) {
  const t0 = Date.now();
  const w = generateWorld(def, src);
  await writeRun(join(OUT, def.id, "v1"), w);
  console.log(`${def.id}: ${w.cells.length} תאים · ${w.obs?.length ?? 0} תחנות · ${Date.now() - t0}ms`);
}
await writeFile(join(OUT, "index.json"), JSON.stringify(worldIndex(), null, 1));
