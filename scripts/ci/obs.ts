/**
 * עדכון מדידות בלבד (spec 9.9, 16.6): מביא את המדידות האחרונות מתחנות השירות המטאורולוגי
 * ומעדכן באתר שכבר פורסם רק את obs.json ואת זמן המקור ב-meta.json – בלי לגעת בתחזית.
 * שימוש: npx tsx scripts/ci/obs.ts <תיקיית האתר, למשל site/>
 * בלי טוקן או כשהמקור נכשל – יוצא בקוד 2 (לא מפרסמים), והמדידות הקודמות נשארות.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { KeyPool, imsTokens, loadEnv } from "@mabachutz/core/node-env";
import { fetchObservations } from "../../data/pipeline/src/ims.js";

loadEnv(join(import.meta.dirname, "..", ".."));
const dir = join(process.argv[2] ?? "site", "data", "v1");
const tokens = imsTokens();
if (!tokens.length) { console.log("IMS: אין טוקן – לא מעדכנים."); process.exit(2); }

try {
  const obs = await new KeyPool(tokens).use((t) => fetchObservations(t));
  const latest = obs.reduce((m, o) => (o.at > m ? o.at : m), "");
  if (!obs.length || !latest) { console.log("IMS: אין מדידות עדכניות – לא מעדכנים."); process.exit(2); }
  const metaPath = join(dir, "meta.json");
  const meta = JSON.parse(readFileSync(metaPath, "utf8"));
  const prev = (meta.sources as { id: string; updated: string }[]).find((s) => s.id === "ims");
  if (prev && prev.updated >= latest) { console.log(`IMS: אין מדידה חדשה (${latest}).`); process.exit(2); }
  meta.sources = [...meta.sources.filter((s: { id: string }) => s.id !== "ims"), { id: "ims", updated: latest, kind: "observation" }];
  writeFileSync(join(dir, "obs.json"), JSON.stringify(obs));
  writeFileSync(metaPath, JSON.stringify(meta));
  console.log(`IMS: ${obs.length} תחנות, עדכני ל-${latest}`);
} catch (err) {
  console.warn("IMS נכשל:", (err as Error).message);
  process.exit(2);
}
