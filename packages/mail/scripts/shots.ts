/**
 * צילומי מסך של המיילים (מחשב 720px / טלפון 390px) – לתיעוד ולבדיקה חזותית.
 *   npm run mail:shots -- [תיקיית קלט] [תיקיית פלט]
 * ברירת מחדל: data/mail/preview → docs/mail/shots (רק קבוצה נבחרת נשמרת ב-docs)
 */
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const src = process.argv[2] ?? join(ROOT, "data/mail/preview");
const out = process.argv[3] ?? join(ROOT, "docs/mail/shots");
const only = (process.env.SHOTS ?? "").split(",").filter(Boolean);
if (!existsSync(src)) { console.log("אין תצוגות – הריצו קודם npm run mail:preview"); process.exit(1); }
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const files = readdirSync(src).filter((f) => f.endsWith(".html") && (!only.length || only.some((o) => f.includes(o))));
for (const f of files) {
  for (const [name, width, mobile] of [["desktop", 720, false], ["mobile", 390, true]] as const) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile });
    // נטפרי/תמונות חסומות: חוסמים כל בקשה חיצונית – המייל לא אמור להזדקק לאף אחת
    await page.route("**/*", (r) => (r.request().url().startsWith("file:") ? r.continue() : r.abort()));
    await page.goto(pathToFileURL(join(src, f)).href);
    await page.screenshot({ path: join(out, f.replace(".html", `.${name}.png`)), fullPage: true });
    await page.close();
  }
  console.log(f);
}
await browser.close();
