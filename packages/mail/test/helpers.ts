/** עזרים לבדיקות: עולם סינתטי בזיכרון + מסד SQLite בזיכרון + ספק "תיבת יציאה" + שעון נשלט */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Cell } from "@mabachutz/core";
import { generateWorld, loadSources, type Sources, WORLDS } from "@mabachutz/pipeline/worlds";
import { deriveKeys } from "../src/crypto.js";
import type { DataAccess, MailEnv } from "../src/dispatch.js";
import { DEFAULT_PREFS, type MailPrefs } from "../src/contracts.js";
import { OutboxProvider, type SendResult, type OutMail } from "../src/provider.js";
import { MailStore, migrate } from "../src/store.js";
import { sqliteDb } from "../src/node/sqlite.js";
import type { WorldBundle } from "../src/samples.js";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
let src: Sources | null = null;
const cache = new Map<string, ReturnType<typeof generateWorld>>();

export async function world(id: string) {
  src ??= await loadSources(ROOT);
  if (!cache.has(id)) cache.set(id, generateWorld(WORLDS.find((w) => w.id === id)!, src));
  return cache.get(id)!;
}

export async function bundle(id: string): Promise<WorldBundle> {
  const w = await world(id);
  const byId = new Map(w.cells.map((c) => [c.id, c]));
  const prev = new Map((w.prev ?? []).map((c) => [c.id, c]));
  return { id, label: id, now: w.now, meta: w.meta, places: w.places, cell: (x) => byId.get(x) ?? null, prev: (x) => prev.get(x) ?? null };
}

export function access(w: Awaited<ReturnType<typeof world>>, over: Partial<{ run: string; cells: Cell[] }> = {}): DataAccess {
  const byId = new Map((over.cells ?? w.cells).map((c) => [c.id, c]));
  const prev = new Map((w.prev ?? []).map((c) => [c.id, c]));
  return {
    meta: async () => ({ ...w.meta, run: over.run ?? w.meta.run }),
    places: async () => w.places,
    cell: async (id) => byId.get(id) ?? null,
    prevCell: async (id) => prev.get(id) ?? null,
  };
}

export async function testEnv(data: DataAccess, start: Date, fail?: (m: OutMail) => SendResult | null) {
  const db = sqliteDb(":memory:");
  await migrate(db);
  const keys = await deriveKeys("test-secret-test-secret-test-secret-1234");
  const provider = new OutboxProvider(undefined, fail);
  let now = start;
  const env: MailEnv = {
    store: new MailStore(db, keys), provider, keys, data, siteUrl: "https://site.test", apiUrl: "https://site.test/api", from: "shalom@site.test",
    clock: () => now, sleep: async () => {},
  };
  return { env, provider, db, setNow: (d: Date) => { now = d; }, getNow: () => now };
}

export const prefs = (over: Partial<MailPrefs["types"]> = {}, rest: Partial<MailPrefs> = {}): MailPrefs => ({ ...DEFAULT_PREFS, ...rest, types: { ...DEFAULT_PREFS.types, ...over } });

/** מוציא אסימון מקישור בתוך מייל שנשלח */
export function tokenFrom(html: string, view: "confirm" | "manage" | "unsub"): string {
  const m = new RegExp(`mail\\.html#${view}=([^"&<]+)`).exec(html);
  if (!m) throw new Error(`no ${view} link`);
  return decodeURIComponent(m[1]!);
}
