/** מייצא את אוסף השאלות לדף המעבדה: data/worlds/cases.json */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CASES } from "./cases.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
writeFileSync(join(ROOT, "data/worlds/cases.json"), JSON.stringify(CASES));
console.log(`${CASES.length} מקרים ← data/worlds/cases.json`);
