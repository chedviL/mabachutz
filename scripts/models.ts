// בדיקת זמינות מודלי Gemini למפתח הראשון (לא מדפיס מפתחות)
import { geminiKeys, loadEnv } from "@mabachutz/core/node-env";
loadEnv(process.cwd());
const key = geminiKeys()[0];
if (!key) throw new Error("אין מפתח Gemini ב-.env");
const models = process.argv.slice(2);
for (const m of models) {
  const t = Date.now();
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
    method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "ענו במילה אחת: מה צבע השמים?" }] }] }), signal: AbortSignal.timeout(20_000),
  });
  const j = (await r.json()) as any;
  const out = r.ok ? j.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("").trim() : (j.error?.message ?? "").slice(0, 120);
  console.log(`${m}: ${r.status} ${Date.now() - t}ms → ${out}`);
}
