/** עוטף ספק AI: סופר קריאות, ומקליט/משחזר תשובות (replay = בלי מכסה, דטרמיניסטי). */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { AIProvider, ModelReply, ToolDef, Turn } from "@mabachutz/advisor";

export class EvalProvider implements AIProvider {
  calls = 0;
  ms = 0;
  key = "";
  private n = 0;
  private tape: Record<string, ModelReply | { error: string }>;

  constructor(private inner: AIProvider | null, private file: string, private mode: "live" | "replay") {
    this.tape = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  }

  /** לפני כל תור בשיחה – מפתח ההקלטה */
  begin(key: string) { this.key = key; this.n = 0; this.calls = 0; this.ms = 0; }

  async generate(system: string, turns: Turn[], tools: ToolDef[], opts: { json: boolean; signal?: AbortSignal }): Promise<ModelReply> {
    const k = `${this.key}#${this.n++}`;
    this.calls++;
    if (this.mode === "replay") {
      const r = this.tape[k];
      if (!r) throw new Error(`replay: אין הקלטה ל-${k}`);
      if ("error" in r) throw new Error(r.error);
      return r;
    }
    const t0 = Date.now();
    try {
      const r = await this.inner!.generate(system, turns, tools, opts);
      this.tape[k] = r;
      return r;
    } catch (e) {
      this.tape[k] = { error: (e as Error).message };
      throw e;
    } finally {
      this.ms += Date.now() - t0;
    }
  }

  save() { if (this.mode === "live") writeFileSync(this.file, JSON.stringify(this.tape)); }
}
