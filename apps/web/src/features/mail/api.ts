/**
 * לקוח שירות המיילים (12א). השירות זמין רק כשיש שרת (config.json → apiBase, או /api בפיתוח) והוא עונה –
 * אחרת שום כפתור או חלון של מיילים לא מוצג (לא מציגים תכונה שלא עובדת). גם כשהמכסה החינמית מלאה (accepting=false) –
 * לא מזמינים מנויים חדשים; דף הקישורים (mail.html) ממשיך לעבוד למנויים הקיימים.
 */
import type { SubscribeRequest } from "@mabachutz/mail/contracts";
import { useEffect, useState } from "react";
import { useData } from "../../lib/data";

export function mailBase(): string | null {
  const b = useData.getState().config.apiBase;
  if (b) return `${b.replace(/\/$/, "")}/mail`;
  return import.meta.env.DEV ? "/api/mail" : null;
}

let healthP: Promise<boolean> | null = null;
export function mailAvailable(): Promise<boolean> {
  const base = mailBase();
  if (!base) return Promise.resolve(false);
  healthP ??= fetch(`${base}/health`, { signal: AbortSignal.timeout(6000) })
    .then(async (r) => { if (!r.ok) return false; const j = (await r.json()) as { closed?: boolean; accepting?: boolean }; return !j.closed && j.accepting !== false; })
    .catch(() => false);
  return healthP;
}

/** האם להציג את רכיבי המייל בכלל */
export function useMailAvailable(): boolean {
  const config = useData((s) => s.config);
  const [ok, setOk] = useState(false);
  useEffect(() => {
    healthP = null;
    let live = true;
    void mailAvailable().then((v) => live && setOk(v));
    return () => { live = false; };
  }, [config]);
  return ok;
}

export type ApiResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function post<T>(path: string, body: unknown, base = mailBase()): Promise<ApiResult<T>> {
  if (!base) return { ok: false, error: "server" };
  try {
    const r = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, ...(j as T) } : { ok: false, error: (j as { error?: string }).error ?? "server" };
  } catch {
    return { ok: false, error: "server" };
  }
}

export const subscribe = (req: SubscribeRequest) => post("/subscribe", req);
export { post as mailPost };

/** מונה כניסות מקישורי מייל – רק סוג המייל, בלי מזהה (12א.8) */
export function countHit(kind: string): void {
  const base = mailBase();
  if (!base) return;
  void fetch(`${base}/hit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ m: kind }), keepalive: true }).catch(() => {});
}
