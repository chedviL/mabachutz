/** npm run brief -- <world|real> <place-id> [from to]  – מדפיס את תמונת המצב שהמודל מקבל */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBrief, ToolsV2 } from "@mabachutz/advisor";
import { fileStore } from "@mabachutz/core/node-env/file-store";
import { WORLDS } from "@mabachutz/pipeline/worlds";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const [world = "rainy-winter", placeId = "jerusalem", from, to, ...tool] = process.argv.slice(2);
const def = WORLDS.find((w) => w.id === world);
const store = await fileStore(def ? join(ROOT, "data/worlds", world, "v1") : join(ROOT, "data/out/v1"), { now: def ? new Date(def.clock) : new Date() });
const place = store.places.find((p) => p.id === placeId);
if (!place) throw new Error(`no place ${placeId}`);
const b = await buildBrief(store, { place, window: from && to ? { from, to } : null });
console.log(b.text);
console.log(`\n— ${b.ids.length} פריטים · ${b.text.length} תווים (~${Math.round(b.text.length / 3.2)} טוקנים)`);
if (tool.length) {
  const t = new ToolsV2(store, b.book, {});
  console.log(`\n## כלי ${tool[0]}\n`, await t.run(tool[0]!, JSON.parse(tool[1] ?? "{}")));
}
