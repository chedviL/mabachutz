/** node:sqlite בממשק של D1 – לפיתוח מקומי ולבדיקות (Node 22.13+). בייצור: D1. */
import { DatabaseSync } from "node:sqlite";
import type { SqlDb, SqlStmt } from "../store.js";

export function sqliteDb(path = ":memory:"): SqlDb & { close(): void } {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL;");
  const stmt = (sql: string, args: unknown[] = []): SqlStmt => ({
    bind: (...v) => stmt(sql, v),
    run: async () => db.prepare(sql).run(...(args as never[])),
    all: async <T>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
    first: async <T>() => (db.prepare(sql).get(...(args as never[])) as T | undefined) ?? null,
  });
  return { prepare: (sql) => stmt(sql), close: () => db.close() };
}
