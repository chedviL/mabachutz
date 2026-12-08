/**
 * בדיקת דפדפן מקצה לקצה של שירות המיילים באתר (פיתוח בלבד; ספק "תיבת יציאה" – לא נשלח מייל):
 * חלון ההזמנה (שעון מדומה) → טופס → מייל אימות בתיבת היציאה → אישור → העדפות → ביטול. מחשב וטלפון.
 *   SITE=http://localhost:5173 npx tsx packages/mail/scripts/site-flow.ts [תיקיית צילומים]
 * נכשל (exit 1) על שגיאת קונסול או שלב שלא עבר.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Page, chromium } from "@playwright/test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const SITE = process.env.SITE ?? "http://localhost:5173";
const OUT = process.argv[2] ?? join(ROOT, "docs/mail/shots");
const OUTBOX = join(ROOT, "data/mail/outbox");
mkdirSync(OUT, { recursive: true });

const problems: string[] = [];
const ok = (cond: unknown, what: string) => { console.log(`${cond ? "✓" : "✗"} ${what}`); if (!cond) problems.push(what); };

function watch(page: Page, tag: string) {
  page.on("console", (m) => { // 401 בדף הקישורים = בדיקה מכוונת של קישור לא תקף
    if (m.type() === "error" && !/Failed to load resource.*(404|terrain|tiles)/i.test(m.text()) && !(tag.includes("mail.html") && /status of 401/.test(m.text()))) problems.push(`[${tag}] console: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push(`[${tag}] pageerror: ${e.message}`));
}

/** האם חלון ההזמנה פתוח (מצב האפליקציה – אנימציית היציאה לא רצה בשעון מדומה) */
const inviteOpen = (page: Page) => page.evaluate(`window.__mailUi.getState().open === "invite"`);

/** מריץ שעון מדומה עם תזוזות עכבר – "שימוש פעיל" */
async function useActively(page: Page, seconds: number) {
  for (let i = 0; i < seconds; i++) {
    await page.mouse.move(200 + (i % 40) * 3, 300 + (i % 7) * 5);
    await page.clock.runFor(1000);
  }
}

function latestOutbox(since: number, to: string): { subject: string; text: string; headers: Record<string, string> } | null {
  if (!existsSync(OUTBOX)) return null;
  const files = readdirSync(OUTBOX).filter((f) => f.endsWith(".json")).map((f) => join(OUTBOX, f)).filter((f) => statSync(f).mtimeMs >= since).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  for (const f of files) { const j = JSON.parse(readFileSync(f, "utf8")); if (j.to === to) return j; }
  return null;
}

const browser = await chromium.launch();
const place = "#p=31.778,35.235,ירושלים";

for (const dev of [{ name: "desktop", viewport: { width: 1280, height: 820 }, mobile: false }, { name: "mobile", viewport: { width: 390, height: 844 }, mobile: true }]) {
  const ctx = await browser.newContext({ viewport: dev.viewport, isMobile: dev.mobile, hasTouch: dev.mobile, deviceScaleFactor: dev.mobile ? 2 : 1, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
  const page = await ctx.newPage();
  watch(page, dev.name);
  await page.clock.install();
  await page.goto(`${SITE}/${place}`);
  await page.waitForTimeout(1500);

  // לא בכניסה
  await useActively(page, 20);
  ok(!(await inviteOpen(page)), `${dev.name}: אין חלון הזמנה אחרי 20 שנ'`);
  // לשונית מוסתרת – הזמן לא נספר
  await page.evaluate(`Object.defineProperty(document, "visibilityState", { configurable: true, get: function () { return "hidden"; } })`);
  await useActively(page, 90);
  ok(!(await inviteOpen(page)), `${dev.name}: לשונית מוסתרת – לא נספר`);
  await page.evaluate(`Object.defineProperty(document, "visibilityState", { configurable: true, get: function () { return "visible"; } })`);
  await useActively(page, 90);
  await page.clock.runFor(8000); // שקט אחרי הפעולה האחרונה
  const shown = await inviteOpen(page);
  if (!shown) console.log("   מצב ההחלטה:", JSON.stringify(await page.evaluate("window.__mailInvite")));
  ok(shown, `${dev.name}: חלון ההזמנה הופיע אחרי ~110 שנ' פעילות`);
  await ctx.close();
}

// ── זרימה חזותית בזמן אמיתי (האנימציות לא רצות בשעון מדומה): החלון נפתח דרך מצב האפליקציה ──
for (const dev of [{ name: "desktop", viewport: { width: 1280, height: 820 }, mobile: false }, { name: "mobile", viewport: { width: 390, height: 844 }, mobile: true }]) {
  const ctx = await browser.newContext({ viewport: dev.viewport, isMobile: dev.mobile, hasTouch: dev.mobile, deviceScaleFactor: dev.mobile ? 2 : 1, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
  const page = await ctx.newPage();
  watch(page, dev.name);
  // כל ריצה = "לקוח" אחר, כדי שהגבלת הקצב (5 בשעה ללקוח) לא תחסום ריצות חוזרות של הבדיקה
  await ctx.route("**/api/mail/**", (r) => r.continue({ headers: { ...r.request().headers(), "cf-connecting-ip": `test-${Date.now()}-${dev.name}` } }));
  await page.goto(`${SITE}/${place}`);
  await page.waitForTimeout(3000);
  await page.evaluate(`window.__mailUi.getState().set({ open: "invite" })`);
  await page.waitForTimeout(1400);
  await page.screenshot({ path: join(OUT, `site-invite.${dev.name}.png`) });

  await page.getByRole("button", { name: "כן, אשמח" }).click();
  await page.waitForTimeout(900);
  ok(await page.getByRole("dialog", { name: "עדכוני מזג אוויר במייל" }).count(), `${dev.name}: הטופס נפתח`);
  ok(await page.locator(".m-chip", { hasText: "ירושלים" }).count(), `${dev.name}: המקום הנוכחי מולא מראש`);
  await page.screenshot({ path: join(OUT, `site-form.${dev.name}.png`) });

  // שגיאות טופס
  await page.getByRole("button", { name: "הצטרפות" }).click();
  ok(await page.getByText("הכתובת לא נראית תקינה").count(), `${dev.name}: שגיאת מייל`);

  const email = `lab-${dev.name}-${Date.now()}@example.com`;
  await page.locator("#m-email").fill(email);
  await page.locator(".m-kind", { hasText: "מה בחוץ היום" }).click();
  await page.getByText("כן, שלחו לי מיילים").click();
  await page.waitForTimeout(3000); // זמן מילוי מינימלי
  const since = Date.now() - 2000;
  await page.getByRole("button", { name: "הצטרפות" }).click();
  await page.getByText("כמעט שם!").waitFor({ timeout: 8000 }).catch(() => null);
  ok(await page.getByText("כמעט שם!").count(), `${dev.name}: הודעת "כמעט שם"`);
  await page.screenshot({ path: join(OUT, `site-sent.${dev.name}.png`) });
  await page.getByRole("button", { name: "מעולה" }).click();
  await page.waitForTimeout(600);

  // אחרי הרשמה – לא מציעים שוב (הזיכרון במכשיר)
  ok(await page.evaluate(`JSON.parse(localStorage.getItem("mb.mailInvite") || "{}").subscribed === true`), `${dev.name}: אחרי הרשמה – לא מוצג שוב`);

  // מייל האימות בתיבת היציאה
  await new Promise((r) => setTimeout(r, 800));
  const verify = latestOutbox(since, email);
  ok(verify, `${dev.name}: מייל אימות נכתב לתיבת היציאה`);
  const token = verify?.text.match(/confirm=([A-Za-z0-9_.-]+)/)?.[1];
  ok(token, `${dev.name}: קישור אישור במייל`);
  await ctx.close();

  // דף הקישורים – בלי שעון מדומה
  const ctx2 = await browser.newContext({ viewport: dev.viewport, isMobile: dev.mobile, hasTouch: dev.mobile, deviceScaleFactor: dev.mobile ? 2 : 1, locale: "he-IL" });
  const p2 = await ctx2.newPage();
  watch(p2, `${dev.name}/mail.html`);
  await p2.goto(`${SITE}/mail.html#confirm=${token}`);
  await p2.getByText("אושר! נרשמתם.").waitFor({ timeout: 8000 }).catch(() => null);
  ok(await p2.getByText("אושר! נרשמתם.").count(), `${dev.name}: אישור הרשמה`);
  ok(/#manage=/.test(p2.url()), `${dev.name}: הכתובת עברה לקישור ניהול`);
  await p2.screenshot({ path: join(OUT, `page-confirmed.${dev.name}.png`), fullPage: true });
  const welcome = latestOutbox(since, email);
  ok(welcome && welcome.subject !== verify?.subject, `${dev.name}: מייל ברוכים הבאים`);
  ok(welcome?.headers["List-Unsubscribe"] && welcome.headers["List-Unsubscribe-Post"], `${dev.name}: כותרות ביטול בלחיצה`);

  // שינוי העדפה ושמירה
  await p2.locator(".m-kind", { hasText: "מה בחוץ השבוע" }).click();
  await p2.getByRole("button", { name: "שמירה" }).click();
  await p2.getByText("✓ נשמר").waitFor({ timeout: 5000 }).catch(() => null);
  ok(await p2.getByText("✓ נשמר").count(), `${dev.name}: שמירת העדפות`);
  await p2.reload();
  await p2.locator(".m-kind").first().waitFor({ timeout: 5000 });
  ok(!(await p2.locator(".m-kind.on", { hasText: "מה בחוץ השבוע" }).count()), `${dev.name}: ההעדפה נשמרה בשרת`);

  // ביטול
  await p2.getByRole("button", { name: "ביטול המנוי ומחיקת הפרטים" }).click();
  await p2.screenshot({ path: join(OUT, `page-unsub-ask.${dev.name}.png`), fullPage: true });
  await p2.getByRole("button", { name: "כן, לבטל ולמחוק" }).click();
  await p2.getByText("המנוי בוטל").waitFor({ timeout: 5000 }).catch(() => null);
  ok(await p2.getByText("המנוי בוטל").count(), `${dev.name}: ביטול ומחיקה`);
  // הקישור הישן כבר לא עובד
  await p2.goto(`${SITE}/mail.html#manage=${new URL(welcome?.headers["List-Unsubscribe"]?.match(/<(https?:[^>]+)>/)?.[1] ?? "http://x/?t=x").searchParams.get("t")}`);
  await p2.reload();
  await p2.getByText("הקישור לא תקף").first().waitFor({ timeout: 5000 }).catch(() => null);
  ok(await p2.getByText("הקישור לא תקף").count(), `${dev.name}: קישור ישן לא תקף אחרי ביטול`);
  await p2.goto(`${SITE}/mail.html`);
  await p2.getByText("ניהול עדכוני המייל").waitFor({ timeout: 5000 }).catch(() => null);
  await p2.screenshot({ path: join(OUT, `page-request.${dev.name}.png`), fullPage: true });
  await ctx2.close();
}

// "לא עכשיו" – לא חוזר באותו ביקור, וגם לא אחרי ביקור חדש בחודש הקרוב
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, locale: "he-IL" });
  const page = await ctx.newPage();
  watch(page, "later");
  await page.clock.install();
  await page.goto(`${SITE}/${place}`);
  await page.waitForTimeout(1200);
  await useActively(page, 100); await page.clock.runFor(8000);
  await page.waitForSelector(".m-invite", { timeout: 4000 }).catch(() => null);
  await page.getByRole("button", { name: "לא עכשיו" }).click();
  await useActively(page, 150); await page.clock.runFor(8000);
  ok(!(await inviteOpen(page)), "לא עכשיו: לא חוזר באותו ביקור");
  await page.clock.fastForward(2 * 3600_000);
  await page.reload(); await page.waitForTimeout(1200);
  await useActively(page, 100); await page.clock.runFor(8000);
  ok(!(await inviteOpen(page)), "לא עכשיו: לא חוזר בביקור הבא");
  await ctx.close();
}

// תפריט: הקישור הקבוע (בזמן אמיתי – האנימציות לא רצות בשעון מדומה)
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, locale: "he-IL" });
  const page = await ctx.newPage();
  watch(page, "menu");
  await page.goto(`${SITE}/${place}`);
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "תפריט" }).first().click();
  await page.waitForTimeout(800);
  ok(await page.getByRole("button", { name: "עדכוני מזג אוויר במייל" }).count(), "פריט קבוע בתפריט");
  await page.screenshot({ path: join(OUT, "site-menu.desktop.png") });
  await ctx.close();
}

// המעבדה
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  watch(page, "lab");
  await page.goto(`${SITE}/mail-lab.html`);
  await page.locator("iframe").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(OUT, "lab-mail.png") });
  await page.getByRole("button", { name: "החלון והטופס באתר" }).click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(OUT, "lab-site.png"), fullPage: true });
  await page.getByRole("button", { name: "תזמון, אירועים ומכסות" }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(OUT, "lab-ops.png"), fullPage: true });
  await page.close();
}

await browser.close();
console.log(problems.length ? `\n${problems.length} בעיות:\n${problems.join("\n")}` : "\nהכול עבר");
process.exit(problems.length ? 1 : 0);
