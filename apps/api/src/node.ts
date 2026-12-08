/**
 * הרצה מקומית: קורא את פלט הצינור מ-data/out/v1. מפתח Gemini מ-.env בשורש (לא חובה – בלעדיו: תבניות).
 * מעבדה (מקומי בלבד, לא קיים ב-Worker): כותרות x-lab-world / x-lab-clock ← עולם בדיקה מ-data/worlds ושעון העולם.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { GeminiProvider, buildBrief } from "@mabachutz/advisor";
import { fileStore } from "@mabachutz/core/node-env/file-store";
import { geminiKeys, loadEnv } from "@mabachutz/core/node-env";
import type { Context } from "hono";
import { mailEnvFromProcess } from "@mabachutz/mail/node";
import { type DataSource, createApp } from "./app.js";
import { mailRoutes } from "./mail/routes.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = join(ROOT, "data/out/v1");
const WORLDS = join(ROOT, "data/worlds");
loadEnv(ROOT);
const LAB = process.env.LAB !== "0";

const keys = geminiKeys();
const gemini = keys.length ? new GeminiProvider(keys, process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || undefined) : null;

const dirSource = (dir: string): DataSource => {
  const json = async (p: string) => JSON.parse(await readFile(join(dir, p), "utf8"));
  return { meta: () => json("meta.json"), places: () => json("places.json"), cell: (id) => (/^c_\d+_\d+$/.test(id) ? json(`cells/${id}.json`).catch(() => null) : Promise.resolve(null)) };
};

/** עולם מהכותרת – רק שם תקין ותיקייה קיימת */
function labWorld(c: Context): string | null {
  if (!LAB) return null;
  const w = c.req.header("x-lab-world") ?? c.req.query("world") ?? "";
  return /^[a-z-]{2,40}$/.test(w) && existsSync(join(WORLDS, w, "v1", "meta.json")) ? join(WORLDS, w, "v1") : null;
}
function labNow(c: Context): Date | null {
  if (!labWorld(c)) return null;
  const t = Date.parse(c.req.header("x-lab-clock") ?? c.req.query("clock") ?? "");
  return Number.isFinite(t) ? new Date(t) : null;
}

const app = createApp(dirSource(OUT), () => gemini, {
  sourceFor: (c) => { const d = labWorld(c); return d ? dirSource(d) : null; },
  nowFor: labNow,
  noLimit: (c) => !!labWorld(c),
});

// מעבדה: "מה המודל רואה" – תמונת המצב v2 למקום
if (LAB) app.get("/api/lab/brief", async (c) => {
  const dir = labWorld(c) ?? OUT;
  const store = await fileStore(dir, { now: labNow(c) ?? new Date(), fresh: true });
  const place = store.places.find((p) => p.id === c.req.query("place")) ?? store.places.find((p) => p.cell === c.req.query("cell"));
  if (!place) return c.json({ error: "no place" }, 404);
  const from = c.req.query("from"), to = c.req.query("to");
  const b = await buildBrief(store, { place, window: from && to ? { from, to } : null });
  return c.json({ text: b.text, items: b.ids.length, chars: b.text.length });
});

// שירות המיילים (12א, docs/mail.md): בפיתוח – SQLite מקומי וספק "תיבת יציאה" (לא נשלח כלום). שליחה אמיתית רק עם MAIL_PROVIDER + מפתח
const mailEnv = await mailEnvFromProcess(ROOT);
app.route("/api/mail", mailRoutes({
  env: mailEnv,
  adminEmail: process.env.MAIL_ADMIN_EMAIL,
  adminToken: process.env.MAIL_ADMIN_TOKEN,
  webhookSecret: process.env.RESEND_WEBHOOK_SECRET,
  lab: LAB ? { testTo: (process.env.MAIL_TEST_TO ?? "").split(",").map((s) => s.trim()).filter(Boolean) } : undefined,
}));

const PORT = Number(process.env.API_PORT) || 8787;
serve({ fetch: app.fetch, port: PORT }, () => console.log(`api: http://localhost:${PORT} · AI: ${gemini ? `Gemini (${keys.length} מפתחות · ${gemini.models.join(" ← ")})` : "כבוי (תבניות בלבד)"}${LAB ? " · מעבדה פעילה" : ""}`));
