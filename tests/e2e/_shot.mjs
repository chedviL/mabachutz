// screenshot helper (dev only): node tests/e2e/_shot.mjs <url> <out> [w h] [script]
import { chromium } from "@playwright/test";
const [,, url, out, w = "1440", h = "900", act = ""] = process.argv;
const b = await chromium.launch();
const mobile = Number(w) < 700;
const p = await b.newPage({ viewport: { width: +w, height: +h }, isMobile: mobile, hasTouch: mobile, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
const errs = [];
p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errs.push(m.type() + ": " + m.text().slice(0, 200)); });
p.on("pageerror", (e) => errs.push("pageerror: " + e.message));
await p.goto(url, { waitUntil: "networkidle" }).catch((e) => errs.push(String(e)));
await p.waitForTimeout(2500);
if (act) { const fn = new Function("p", `return (async()=>{${act}})()`); await fn(p).catch((e) => errs.push("act: " + e.message)); await p.waitForTimeout(Number(process.env.WAIT || 3000)); }
await p.screenshot({ path: out });
console.log(errs.join("\n") || "no console errors");
await b.close();
