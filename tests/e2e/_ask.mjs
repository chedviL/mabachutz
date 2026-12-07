// dev only: asks a sequence of questions in the real UI and prints the advisor headlines
import { chromium } from "@playwright/test";
const [,, url, ...qs] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 860 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
const errs = [];
p.on("pageerror", (e) => errs.push("pageerror: " + e.message));
p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
await p.goto(url); await p.waitForTimeout(1500);
for (const q of qs) {
  const n = await p.locator(".l-answer-head").count();
  await p.locator("form.l-field input").last().fill(q); await p.keyboard.press("Enter");
  await p.waitForFunction((n) => document.querySelectorAll(".l-answer-head").length > n, n, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(400);
  const heads = await p.locator(".l-answer-head").allTextContents();
  console.log(`Q: ${q}\n   A: ${heads.at(-1) ?? "(none)"}`);
}
console.log(errs.length ? errs.join("\n") : "no errors");
await b.close();
