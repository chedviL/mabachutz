/**
 * בדיקת מפתחות – מדפיס רק שמות, אורך ותוצאה. לעולם לא את הערך עצמו.
 * הרצה: npm run keys:check
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { GEMINI_RE, IMS_RE, loadEnv, secrets } from "@mabachutz/core/node-env";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
console.log(existsSync(join(ROOT, ".env")) ? "✓ נמצא קובץ .env" : "✗ אין קובץ .env בשורש הפרויקט");
loadEnv(ROOT);

const shape = (v: string) => `${v.length} תווים${/\s/.test(v) ? ", ⚠ יש רווח" : ""}${/^AIza/.test(v) ? ", פורמט Google" : ""}`;

async function gemini(k: string): Promise<string> {
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": k }, signal: AbortSignal.timeout(15_000) });
  if (r.ok) return "✓ עובד";
  if (r.status === 429) return "⏳ תקין אבל המכסה נגמרה כרגע";
  return `✗ נדחה (${r.status})`;
}
async function ims(k: string): Promise<string> {
  const r = await fetch("https://api.ims.gov.il/v1/envista/stations", { headers: { Authorization: `ApiToken ${k}` }, signal: AbortSignal.timeout(15_000) });
  if (r.ok) { const j = (await r.json()) as unknown[]; return `✓ עובד (${j.length} תחנות)`; }
  return `✗ נדחה (${r.status})`;
}

const other = Object.keys(process.env).filter((n) => /GEMINI|GOOGLE|IMS|KEY|TOKEN/i.test(n) && !GEMINI_RE.test(n) && !IMS_RE.test(n) && !/^(npm_|PROCESSOR|PATH|CLAUDE|SSL|VSCODE|GIT|ELECTRON)/i.test(n));
for (const [label, re, test] of [["Gemini", GEMINI_RE, gemini], ["IMS", IMS_RE, ims]] as const) {
  const list = secrets(re);
  console.log(`\n${label}: ${list.length} מפתחות`);
  for (const s of list) console.log(`  ${s.name}: ${shape(s.value)} → ${await test(s.value).catch((e) => `✗ שגיאת רשת (${(e as Error).message})`)}`);
}
if (other.length) console.log(`\nמשתנים שלא זוהו (לבדוק שם): ${other.join(", ")}`);
