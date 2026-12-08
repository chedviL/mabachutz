/**
 * תצוגה מקדימה מהירה מהשורה: מרנדר את כל סוגי המיילים לכל עולמות הבדיקה לתיקייה.
 *   npm run mail:preview --  [תיקיית פלט]   (ברירת מחדל: data/mail/preview)
 * דורש עולמות בדיקה: npm run worlds
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sampleSet } from "../src/samples.js";
import { render } from "../src/render/index.js";
import { loadWorld, WORLD_IDS } from "./worlds.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const out = process.argv[2] ?? join(ROOT, "data/mail/preview");
mkdirSync(out, { recursive: true });
let n = 0;
for (const id of WORLD_IDS) {
  const w = loadWorld(ROOT, id);
  if (!w) { console.log(`חסר עולם ${id} – הריצו npm run worlds`); continue; }
  for (const s of sampleSet(w)) {
    const r = render(s.model);
    writeFileSync(join(out, `${id}--${s.id}.html`), r.html);
    writeFileSync(join(out, `${id}--${s.id}.txt`), `${r.subject}\n\n${r.text}`);
    console.log(`${id} · ${s.id}: ${r.subject}`);
    n++;
  }
}
console.log(`\n${n} מיילים נכתבו ל-${out}`);
