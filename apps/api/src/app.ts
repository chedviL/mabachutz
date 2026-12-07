/** שרת היועץ – Hono (docs/architecture.md סעיף 5). אותו קוד ל-Node מקומי ול-Cloudflare Worker. */
import { type Context, Hono } from "hono";
import { AskRequest, type Cell, type Meta, type Place } from "@mabachutz/core";
import { type AIProvider, ask } from "@mabachutz/advisor";

export type DataSource = { meta(): Promise<Meta>; places(): Promise<Place[]>; cell(id: string): Promise<Cell | null> };

/** הגבלת קצב פשוטה בזיכרון (spec 16.7): 5 בדקה, 20 ביום למכשיר. ב-Worker יוחלף ב-Rate Limiting binding + D1. */
const hits = new Map<string, number[]>();
function limited(device: string, now: number): string | null {
  const list = (hits.get(device) ?? []).filter((t) => now - t < 86400_000);
  if (list.filter((t) => now - t < 60_000).length >= 5) return "רגע, יותר מדי שאלות בדקה. נסו שוב עוד מעט.";
  if (list.length >= 20) return "הגעתם ל-20 שאלות היום. נתראה מחר.";
  list.push(now); hits.set(device, list);
  return null;
}

export type AppOptions = {
  /** מקור נתונים לבקשה (מעבדה: עולם בדיקה לפי כותרת). ברירת מחדל: src */
  sourceFor?: (c: Context) => DataSource | null;
  /** "עכשיו" לבקשה (מעבדה: שעון העולם). ברירת מחדל: השעון האמיתי */
  nowFor?: (c: Context) => Date | null;
  /** בלי הגבלת קצב (מעבדה) */
  noLimit?: (c: Context) => boolean;
};

export function createApp(src: DataSource, ai: () => AIProvider | null, opts: AppOptions = {}) {
  const app = new Hono();
  app.get("/api/health", (c) => c.json({ ok: true }));
  app.post("/api/ask", async (c) => {
    const parsed = AskRequest.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "bad request" }, 400);
    const device = c.req.header("x-device") ?? "anon";
    const lim = opts.noLimit?.(c) ? null : limited(device, Date.now());
    if (lim) return c.json({ blocks: [{ type: "headline", text: lim }], actions: [], intent: "limit", fallback: true });
    const ds = opts.sourceFor?.(c) ?? src;
    const [meta, places] = await Promise.all([ds.meta(), ds.places()]);
    const cache = new Map<string, Cell | null>();
    const store = {
      places, meta, now: opts.nowFor?.(c) ?? new Date(),
      getCell: async (id: string) => { if (!cache.has(id)) cache.set(id, await ds.cell(id)); return cache.get(id)!; },
    };
    const t0 = Date.now();
    const res = await ask(parsed.data, { store, ai: ai(), closed: meta.closed });
    console.log(`ask [${res.intent}${res.fallback ? ", fallback" : ""}] ${Date.now() - t0}ms`); // בלי טקסט השאלה (9.10)
    return c.json(res);
  });
  return app;
}
