import { chromium } from "playwright";
const out = process.argv[2];
const base = "http://localhost:5174/?lab&world=rainy-winter";
const browser = await chromium.launch();
for (const [name, opts] of [["desktop", { viewport: { width: 1366, height: 820 } }], ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  const ctx = await browser.newContext({ ...opts, locale: "he-IL" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const clock = await page.evaluate(() => new Date().toISOString());
  await page.screenshot({ path: `${out}/${name}-0.png` });
  await page.getByRole("button", { name: /מעבדה/ }).first().click().catch(() => {});
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${name}-1-panel.png` });
  // run d01
  const btn = page.locator("aside button", { hasText: "d08" }).first();
  const caseText = await btn.innerText().catch(() => "?");
  await btn.click();
  await page.waitForTimeout(500); await page.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("🧪")); return !(b && b.textContent.includes("…")) && ![...document.querySelectorAll("aside button")].some((x) => x.disabled); }, null, { timeout: 60000 }).catch(() => errors.push("timeout waiting for case"));
  await page.waitForTimeout(1500);
  const debug = (await page.locator("aside .border-t").count()) ? await page.locator("aside .border-t").innerText() : "(panel closed)";
  await page.screenshot({ path: `${out}/${name}-2-answer.png` });
  // brief tab
  if (!(await page.locator("aside").count())) await page.getByRole("button", { name: /מעבדה/ }).first().click();
  await page.waitForTimeout(400);
  await page.locator("aside button", { hasText: "מה המודל רואה" }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${name}-3-brief.png` });
  console.log(JSON.stringify({ name, clock, caseText, debug, errors }, null, 1));
  await ctx.close();
}
await browser.close();
