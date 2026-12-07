// dev only: loads a URL, lists every request host (NetFree: must all be ours) and console errors
import { chromium } from "@playwright/test";
const [,, url, w = "1440", h = "900"] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: +h }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
const hosts = new Map(); const errs = []; const bad = [];
p.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http")) hosts.set(u.host, (hosts.get(u.host) ?? 0) + 1); });
p.on("response", (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url().slice(0, 120)}`); });
p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
p.on("pageerror", (e) => errs.push("pageerror: " + e.message));
const t0 = Date.now();
await p.goto(url, { waitUntil: "domcontentloaded" });
await p.getByText("שאלו כל דבר").first().waitFor({ timeout: 15000 }).catch(() => errs.push("ask field not visible"));
const tAsk = Date.now() - t0;
await p.waitForTimeout(5000);
console.log(JSON.stringify({ askVisibleMs: tAsk, hosts: Object.fromEntries(hosts), bad: bad.slice(0, 10), errors: errs.slice(0, 10) }, null, 1));
await b.close();
