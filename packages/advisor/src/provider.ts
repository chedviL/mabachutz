/** ספק AI מופשט (docs/architecture.md סעיף 5). Gemini עכשיו; מתאם אחר = קובץ אחד. */
import { KeyError, KeyPool } from "@mabachutz/core/node-env/pool";
import type { ToolDef } from "./tools.js";

export type Turn =
  | { role: "user"; text: string }
  | { role: "model"; text?: string; calls?: Call[] }
  | { role: "tool"; results: { name: string; result: unknown }[] };

/** sig = thoughtSignature – חובה להחזיר ל-Gemini 3 בתור הבא */
export type Call = { name: string; args: Record<string, unknown>; sig?: string };
export type ModelReply = { text?: string; calls?: Call[] };

export interface AIProvider {
  generate(system: string, turns: Turn[], tools: ToolDef[], opts: { json: boolean; signal?: AbortSignal }): Promise<ModelReply>;
}

/** סדר המודלים: הראשון עיקרי, השאר גיבוי. lite מהיר פי 10+ (נמדד 07/12/2026, docs/feasibility.md). */
export const DEFAULT_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"];
const PER_CALL_MS = 5_000;

/** המודל עצמו לא זמין (לא תלוי במפתח) */
class ModelError extends Error { constructor(public status: number, msg: string) { super(msg); } }

/**
 * Gemini דרך REST ישיר (בלי SDK – קל ל-Worker).
 * כמה מפתחות × כמה מודלים: לכל מודל מאגר מפתחות משלו (המכסה החינמית נספרת לכל מודל בנפרד).
 * מודל שהוסר (404) – מושבת; עמוס (5xx) – נח 30 שנ'. כשנגמרים הכל ← QuotaError ← תבניות.
 */
export class GeminiProvider implements AIProvider {
  private pools: Map<string, KeyPool>;
  private modelUntil = new Map<string, number>();
  readonly models: string[];

  constructor(keys: string | string[], models: string | string[] = DEFAULT_MODELS) {
    const ks = Array.isArray(keys) ? keys : [keys];
    this.models = (Array.isArray(models) ? models : models.split(",")).map((m) => m.trim()).filter(Boolean);
    this.pools = new Map(this.models.map((m) => [m, new KeyPool(ks)]));
  }

  async generate(system: string, turns: Turn[], tools: ToolDef[], opts: { json: boolean; signal?: AbortSignal }): Promise<ModelReply> {
    const contents = turns.map((t) => {
      if (t.role === "user") return { role: "user", parts: [{ text: t.text }] };
      if (t.role === "model") return { role: "model", parts: [...(t.text ? [{ text: t.text }] : []), ...(t.calls ?? []).map((c) => ({ functionCall: { name: c.name, args: c.args }, ...(c.sig ? { thoughtSignature: c.sig } : {}) }))] };
      return { role: "user", parts: t.results.map((r) => ({ functionResponse: { name: r.name, response: { result: r.result } } })) };
    });
    const body: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: 0.3, maxOutputTokens: 1024, thinkingConfig: { thinkingLevel: "minimal" }, ...(opts.json && tools.length === 0 ? { responseMimeType: "application/json" } : {}) },
    };
    if (tools.length) body.tools = [{ functionDeclarations: tools }];
    const payload = JSON.stringify(body);

    let lastErr: unknown = new QuotaError();
    for (const model of this.models) {
      if ((this.modelUntil.get(model) ?? 0) > Date.now()) continue;
      try {
        const j = await this.pools.get(model)!.use((key) => this.call(model, key, payload, opts.signal));
        return parse(j);
      } catch (e) {
        if (e instanceof ModelError) {
          this.modelUntil.set(model, e.status === 404 ? Infinity : Date.now() + 15_000);
          lastErr = e;
          continue;
        }
        if (e instanceof KeyError) { lastErr = new QuotaError(); continue; } // כל המפתחות נחים במודל הזה ← המודל הבא
        throw e;
      }
    }
    throw lastErr instanceof ModelError ? new QuotaError() : lastErr;
  }

  private async call(model: string, key: string, payload: string, signal?: AbortSignal): Promise<unknown> {
    // מודל שלא עונה תוך PER_CALL_MS – עוברים לבא (בעומס Google מודל יכול "להיתקע" דקות)
    const limit = AbortSignal.timeout(PER_CALL_MS);
    let res: Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: payload,
        signal: signal ? AbortSignal.any([signal, limit]) : limit,
      });
    } catch (e) {
      if (limit.aborted && !signal?.aborted) {
        console.warn(`gemini ${model} timeout ${PER_CALL_MS}ms`);
        throw new ModelError(504, `Gemini ${model} timeout`);
      }
      throw e;
    }
    if (res.ok) return res.json();
    const t = await res.text();
    if (res.status === 404 || res.status >= 500) {
      console.warn(`gemini ${model} ${res.status}: ${t.slice(0, 160).replace(/\s+/g, " ")}`);
      throw new ModelError(res.status, `Gemini ${model} ${res.status}`);
    }
    // 400 נחשב תקלת מפתח רק אם השגיאה אומרת זאת (אחרת – בעיה בבקשה)
    if ([401, 403, 429].includes(res.status) || (res.status === 400 && /API key|API_KEY/i.test(t))) {
      const quota = t.match(/"quotaId":\s*"([^"]+)"/)?.[1]; // איזו מכסה נגמרה (בלי פרטי מפתח)
      console.warn(`gemini ${model} ${res.status}${quota ? ` ${quota}` : ""}`);
      throw new KeyError(res.status, `Gemini ${res.status}`);
    }
    throw new Error(`Gemini ${res.status}: ${t.slice(0, 300)}`);
  }
}

function parse(j: any): ModelReply {
  const parts: any[] = j.candidates?.[0]?.content?.parts ?? [];
  const calls = parts.filter((p) => p.functionCall).map((p): Call => ({ name: p.functionCall.name, args: p.functionCall.args ?? {}, ...(p.thoughtSignature ? { sig: p.thoughtSignature } : {}) }));
  const text = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("");
  return { ...(text ? { text } : {}), ...(calls.length ? { calls } : {}) };
}

export class QuotaError extends Error { constructor() { super("ai-unavailable"); } }
