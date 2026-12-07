/**
 * טעינת סודות מ-.env בשורש (Node בלבד – לא לדפדפן). סובלני ל-BOM, מירכאות, "export", הערות, רווחים.
 * תומך בכמה מפתחות לאותו שירות: GEMINI_API_KEY, GEMINI_API_KEY_2, GEMINI_KEYS=a,b,c וכו'.
 * לא מדפיס ערכים לעולם (כלל 13).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

export function loadEnv(root: string): void {
  let raw: string;
  try { raw = readFileSync(join(root, ".env"), "utf8"); } catch { return; }
  for (let line of raw.replace(/^﻿/, "").split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith("#")) continue;
    line = line.replace(/^export\s+/, "");
    const i = line.search(/[=:]/);
    if (i <= 0) continue;
    const key = line.slice(0, i).trim().toUpperCase().replace(/[\s-]+/g, "_");
    let val = line.slice(i + 1).trim();
    if (/^(['"]).*\1$/.test(val)) val = val.slice(1, -1);
    else val = val.replace(/\s+#.*$/, "");
    if (key && val && !process.env[key]) process.env[key] = val;
  }
}

/** כל הערכים של משתנים ששמם מתאים לתבנית, כולל רשימות מופרדות בפסיק/רווח. בלי כפילויות. */
export function secrets(pattern: RegExp): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  const seen = new Set<string>();
  const names = Object.keys(process.env).filter((n) => pattern.test(n)).sort();
  for (const n of names) {
    const parts = (process.env[n] ?? "").split(/[,;\s]+/).map((x) => x.trim().replace(/^['"]|['"]$/g, "")).filter(Boolean);
    parts.forEach((v, i) => { if (!seen.has(v)) { seen.add(v); out.push({ name: parts.length > 1 ? `${n}[${i + 1}]` : n, value: v }); } });
  }
  return out;
}

export const GEMINI_RE = /^(GEMINI|GOOGLE(_GENERATIVE)?(_AI)?)(_API)?_?KEYS?(_?\d+)?$/;
export const IMS_RE = /^IMS(_API)?_?(TOKEN|KEY|APITOKEN)S?(_?\d+)?$/;

export const geminiKeys = () => secrets(GEMINI_RE).map((s) => s.value);
export const imsTokens = () => secrets(IMS_RE).map((s) => s.value);
export const geminiKey = () => geminiKeys()[0];
export const imsToken = () => imsTokens()[0];
export { KeyError, KeyPool } from "./pool.js";
