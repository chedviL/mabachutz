/**
 * D1 דרך ה-REST API של Cloudflare – כדי שהמתזמן (GitHub Actions) יעבוד על אותו מסד נתונים של ה-Worker.
 * https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/
 * דורש: CF_ACCOUNT_ID, CF_D1_DATABASE_ID, CF_API_TOKEN (הרשאת D1:Edit בלבד).
 */
import type { SqlDb, SqlStmt } from "../store.js";

export function d1Http(accountId: string, databaseId: string, token: string): SqlDb {
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
  const q = async (sql: string, params: unknown[]) => {
    const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ sql, params }) });
    const j = (await r.json()) as { success: boolean; errors?: { message: string }[]; result?: { results: unknown[] }[] };
    if (!j.success) throw new Error(`D1: ${j.errors?.map((e) => e.message).join("; ") ?? r.status}`);
    return j.result?.[0]?.results ?? [];
  };
  const stmt = (sql: string, args: unknown[] = []): SqlStmt => ({
    bind: (...v) => stmt(sql, v),
    run: () => q(sql, args),
    all: async <T>() => ({ results: (await q(sql, args)) as T[] }),
    first: async <T>() => ((await q(sql, args))[0] as T | undefined) ?? null,
  });
  return { prepare: (sql) => stmt(sql) };
}
