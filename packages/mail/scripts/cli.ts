/**
 * כלי שורת פקודה לשירות המיילים.
 *   npm run mail -- dispatch [--dry]     ריצת תזמון ושליחה אחת (GitHub Actions כל שעה)
 *   npm run mail -- capacity              טבלת קיבולת מול מכסות הספקים
 *   npm run mail -- status                מספר מנויים, שימוש במכסה, ריצה אחרונה
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "@mabachutz/core/node-env";
import { Budget } from "../src/budget.js";
import { fits, table } from "../src/capacity.js";
import { runDispatch } from "../src/dispatch.js";
import { mailEnvFromProcess } from "../src/node/env.js";
import { AllowlistProvider, sendWithRetry } from "../src/provider.js";
import { render } from "../src/render/index.js";
import { sampleSet } from "../src/samples.js";
import { MAIL_TEXTS } from "../src/texts.js";
import { loadWorld, WORLD_IDS } from "./worlds.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
loadEnv(ROOT);
const [cmd = "status", ...args] = process.argv.slice(2);

if (cmd === "capacity") {
  console.table(table());
  for (const p of ["resend", "brevo"]) console.log(p, fits(p));
  process.exit(0);
}

const env = await mailEnvFromProcess(ROOT, process.env, { requireSecret: process.env.CI === "true" });
if (cmd === "dispatch") {
  if (process.env.MAIL_ENABLED === "0") { console.log("MAIL_ENABLED=0 – כבוי"); process.exit(0); }
  const r = await runDispatch(env, { dryRun: args.includes("--dry") });
  console.log(JSON.stringify({ ...r, items: r.items.map((i) => ({ kind: i.kind, status: i.status })) }, null, 2));
  // כשל של יותר מחצי מהשליחות – יציאה עם שגיאה, כדי ש-Actions יתריע
  if (r.failed > 0 && r.failed >= r.sent) process.exit(2);
} else if (cmd === "status") {
  const now = new Date();
  console.log({ provider: env.provider.id, subscribers: await env.store.counts(), budget: await new Budget(env.store, env.provider.id).state(now), last: await env.store.getState("lastDispatch") });
} else if (cmd === "test") {
  // שליחת בדיקה: רק לכתובות ב-MAIL_TEST_TO, עם "[בדיקה]" בכותרת, בתוך התקציב
  const [sampleId = "shabbat", worldId = "thursday-shabbat"] = args;
  const testTo = (process.env.MAIL_TEST_TO ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!testTo.length) { console.log("MAIL_TEST_TO לא הוגדר ב-.env"); process.exit(1); }
  const w = loadWorld(ROOT, worldId);
  if (!w) { console.log(`אין עולם ${worldId}. אפשרויות: ${WORLD_IDS.join(", ")}, real`); process.exit(1); }
  const s = sampleSet(w, { siteUrl: env.siteUrl }).find((x) => x.id === sampleId);
  if (!s) { console.log(`אין דוגמה ${sampleId}. אפשרויות: ${sampleSet(w).map((x) => x.id).join(", ")}`); process.exit(1); }
  const out = render(s.model);
  const p = new AllowlistProvider(env.provider, testTo);
  const budget = new Budget(env.store, env.provider.id);
  for (const to of testTo) {
    if (!(await budget.canSend(0, new Date())).ok) { console.log("המכסה היומית נוצלה"); break; }
    const r = await sendWithRetry(p, { to, from: env.from, fromName: MAIL_TEXTS.senderName, replyTo: env.replyTo, subject: `[בדיקה] ${out.subject}`, html: out.html, text: out.text, headers: {}, tag: "lab" }, 1, 0);
    if (r.ok) await budget.consume(new Date());
    console.log(`${to.replace(/^(.{2}).*(@.*)$/, "$1•••$2")} · ${env.provider.id} · ${r.ok ? `נשלח (${r.id})` : `לא נשלח: ${r.error}`}`);
  }
} else {
  console.log("פקודות: dispatch [--dry] | capacity | status | test [סוג] [עולם]");
}
