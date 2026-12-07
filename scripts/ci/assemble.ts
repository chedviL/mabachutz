/**
 * מרכיב את האתר לפרסום (apps/web/dist): נתונים, אריחי גובה ותצורה – הכל מהדומיין שלנו (נטפרי).
 * prev-cells לא מתפרסם. config.json: כתובת שרת היועץ (API_BASE), אם הוגדרה – אחרת היועץ רץ בדפדפן.
 */
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "../..");
const DIST = join(ROOT, "apps/web/dist");
const DATA = join(ROOT, "data/out/v1");
if (!existsSync(join(DIST, "index.html"))) throw new Error("dist missing – run the web build first");
if (!existsSync(join(DATA, "meta.json"))) throw new Error("data missing – run the pipeline first");

rmSync(join(DIST, "data"), { recursive: true, force: true });
cpSync(DATA, join(DIST, "data/v1"), { recursive: true, filter: (src) => !src.includes("prev-cells") });
const terrain = join(ROOT, "data/tiles/terrain");
if (existsSync(terrain)) cpSync(terrain, join(DIST, "terrain"), { recursive: true });
else console.warn("אין אריחי גובה – המפה תוצג בלי תבליט");

const apiBase = (process.env.API_BASE ?? "").trim();
writeFileSync(join(DIST, "config.json"), JSON.stringify(apiBase ? { apiBase } : {}));
// מעבדת העיצוב לא מתפרסמת
rmSync(join(DIST, "design-lab.html"), { force: true });
writeFileSync(join(DIST, ".nojekyll"), "");

const meta = JSON.parse(readFileSync(join(DATA, "meta.json"), "utf8"));
console.log(`assembled: run ${meta.run} · ${meta.cells.length} cells · alerts ${meta.alertsOk === false ? "unavailable" : meta.alerts.length}${apiBase ? " · api on" : " · advisor in browser"}`);
