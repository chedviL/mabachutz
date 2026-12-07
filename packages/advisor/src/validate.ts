/** spec 9.8 – אימות תשובה לפני שליחה */
import { type Block, MapAction } from "@mabachutz/core";
import type { Ledger } from "./tools.js";

const FORBIDDEN: [RegExp, string][] = [
  [/בטוח(?:ה|ים|ות)?/g, "סביר"],
  [/מובטח(?:ת|ים|ות)?/g, "צפוי"],
  [/אין שום סיכון/g, "הסיכון נמוך"],
];

/** מספרים שמותר להופיע בלי כלי: מספרי השעות בטווח מה-AI והמספרים מהשאלה עצמה */
export function unbackedNumbers(text: string, ledger: Ledger, allowed: number[]): number[] {
  const bad: number[] = [];
  const nums = text.replace(/(\d{1,2}):(\d{2})/g, (_, h) => ` ${h} `).matchAll(/-?\d+(?:\.\d+)?/g);
  for (const m of nums) {
    const n = Math.abs(Number(m[0]));
    if (n === 0) continue;
    const ok = [...ledger.numbers, ...allowed].some((v) => Math.abs(Math.abs(v) - n) <= 0.6);
    if (!ok) bad.push(n);
  }
  return bad;
}

export function scrubForbidden(text: string): string {
  return FORBIDDEN.reduce((t, [re, rep]) => t.replace(re, rep), text);
}

export type Validation = { ok: boolean; problems: string[]; blocks: Block[]; actions: MapAction[] };

export function validateAnswer(blocks: Block[], rawActions: unknown[], ledger: Ledger, allowed: number[]): Validation {
  const problems: string[] = [];
  const clean = blocks.map((b) => ("text" in b ? { ...b, text: scrubForbidden(b.text) } : b));
  for (const b of clean) {
    const texts = b.type === "followups" ? b.items : "text" in b ? [b.text] : [];
    for (const t of texts) {
      if (b.type === "followups") continue; // שאלות המשך אינן טענות
      const bad = unbackedNumbers(t, ledger, allowed);
      if (bad.length) problems.push(`מספרים לא מגובים: ${bad.join(", ")}`);
    }
  }
  if (!clean.some((b) => b.type === "headline")) problems.push("חסרה שורה תחתונה");
  const actions: MapAction[] = [];
  for (const a of rawActions) {
    const p = MapAction.safeParse(a);
    if (p.success) actions.push(p.data); // פעולה לא מוכרת – נזרקת בשקט (9.6)
  }
  return { ok: problems.length === 0, problems, blocks: clean, actions };
}
