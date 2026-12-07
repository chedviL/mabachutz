/**
 * בדיקת עשן – שלב 0. מניח שרצים: vite preview (4173) + api (8787).
 * בודק: אפס שגיאות קונסול, אפס בקשות לדומיין זר (נטפרי, כלל 2), שאלה מיידית, הקשר, ופעולת מפה.
 */
import { expect, type Page, test } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://localhost:4173";

function watch(page: Page) {
  const errors: string[] = [];
  const foreign: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (!["localhost", "127.0.0.1"].includes(u.hostname) && !u.protocol.startsWith("data") && !u.protocol.startsWith("blob")) foreign.push(r.url());
  });
  return { errors, foreign };
}

for (const device of [
  { name: "desktop", viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
  { name: "mobile", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
]) {
  test.describe(device.name, () => {
    test.use({ viewport: device.viewport, isMobile: device.isMobile, hasTouch: device.hasTouch, locale: "he-IL", timezoneId: "Asia/Jerusalem", permissions: [] });

    test("entry → immediate question → map reacts", async ({ page }, info) => {
      const w = watch(page);
      await page.goto(BASE);
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      const input = page.getByRole("textbox", { name: "שאלו כל דבר על מזג האוויר..." });
      await expect(input).toBeVisible();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `tests/e2e/out/${device.name}-1-entry.png` });

      await input.fill("מה ללבוש מחר בבוקר בירושלים?");
      await input.press("Enter");
      await expect(page.getByRole("heading", { name: "ירושלים" })).toBeVisible({ timeout: 15_000 });
      await expect(page.locator("text=מורגש").first()).toBeVisible();
      await expect(page.getByText("מציגים:")).toBeVisible(); // set_time ← פס "לא עכשיו"
      await page.waitForTimeout(2200);
      await page.screenshot({ path: `tests/e2e/out/${device.name}-2-answer.png` });

      // שאלת המשך – אותה שיחה, אותו מקום
      const box = page.getByRole("textbox").last();
      await box.fill("ומה בערב?");
      await box.press("Enter");
      await expect(page.locator("[aria-label='שיחה'] .font-display").nth(1)).toBeVisible({ timeout: 15_000 });

      // השוואה
      await box.fill("איפה נעים יותר מחר, בירושלים או בבית שמש?");
      await box.press("Enter");
      await expect(page.locator(".pin-num")).toHaveCount(2, { timeout: 15_000 });
      await page.waitForTimeout(1800);
      await page.screenshot({ path: `tests/e2e/out/${device.name}-3-compare.png` });

      // שכבת גשם + ציר זמן
      await page.getByRole("radio", { name: "גשם" }).click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `tests/e2e/out/${device.name}-4-rain.png` });

      info.annotations.push({ type: "errors", description: JSON.stringify(w.errors) }, { type: "foreign", description: JSON.stringify(w.foreign) });
      expect(w.foreign, "בקשות לדומיין זר").toEqual([]);
      expect(w.errors, "שגיאות קונסול").toEqual([]);
    });

    test("question without place → clarify buttons → typed place", async ({ page }) => {
      const w = watch(page);
      await page.goto(BASE);
      const input = page.getByRole("textbox", { name: "שאלו כל דבר על מזג האוויר..." });
      await input.fill("צריך מטריה?");
      await input.press("Enter");
      await expect(page.getByRole("button", { name: "הקלדת ישוב" })).toBeVisible({ timeout: 15_000 });
      await page.getByRole("button", { name: "הקלדת ישוב" }).click();
      await page.getByRole("textbox", { name: "חפשו ישוב..." }).fill("בני ברק");
      await page.getByRole("button", { name: /^בני ברק/ }).click();
      await expect(page.getByRole("heading", { name: "בני ברק" })).toBeVisible({ timeout: 15_000 });
      await expect(page.locator("[aria-label='שיחה'] p.font-display").last()).not.toHaveText("איפה אתם?", { timeout: 15_000 });
      await page.screenshot({ path: `tests/e2e/out/${device.name}-5-clarify.png` });
      expect(w.errors).toEqual([]);
      expect(w.foreign).toEqual([]);
    });

    test("click on map opens place panel", async ({ page }) => {
      const w = watch(page);
      await page.goto(BASE);
      await page.waitForTimeout(2000);
      // לוחצים על המפה ליד תווית עיר שלא מכוסה בפס היועץ (לא על פס היועץ)
      const label = page.locator(".city-label", { hasText: device.isMobile ? "תל אביב" : "מצפה רמון" });
      const b = (await label.boundingBox())!;
      await page.mouse.click(b.x + b.width / 2, b.y + b.height + 12);
      await expect(page.locator("text=מורגש").first()).toBeVisible({ timeout: 10_000 });
      await page.screenshot({ path: `tests/e2e/out/${device.name}-6-click.png` });
      expect(w.errors).toEqual([]);
    });
  });
}
