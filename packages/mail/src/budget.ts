/**
 * תקציב שליחה קשיח (16.7, 12א.9): לעולם לא חוצים את מכסת הספק – עוצרים לפני.
 * מכסה יומית וחודשית, מרווח ביטחון, וחלק שמור למיילי אימות ולאזהרות רשמיות.
 */
import { ilParts } from "@mabachutz/core";
import { MAIL_CONFIG, PROVIDER_LIMITS } from "./config.js";
import type { MailStore } from "./store.js";

export type BudgetState = { provider: string; day: number; month: number; dayCap: number; monthCap: number; reservedFrom: number; warn: boolean };

export class Budget {
  constructor(private store: MailStore, readonly provider: string, private limits = PROVIDER_LIMITS[provider] ?? PROVIDER_LIMITS.resend!) {}

  private keys(now: Date) {
    const day = ilParts(now).date;
    return { day, month: day.slice(0, 7), key: `sent:${this.provider}` };
  }

  async state(now: Date): Promise<BudgetState> {
    const k = this.keys(now);
    const [day, month] = await Promise.all([this.store.count(k.day, k.key), this.store.countMonth(k.month, k.key)]);
    const dayCap = Math.floor(this.limits.perDay * MAIL_CONFIG.budget.safety);
    const monthCap = Math.floor(this.limits.perMonth * MAIL_CONFIG.budget.safety);
    const reservedFrom = Math.floor(dayCap * (1 - MAIL_CONFIG.budget.reserve));
    return { provider: this.provider, day, month, dayCap, monthCap, reservedFrom, warn: day >= dayCap * MAIL_CONFIG.budget.warnAt || month >= monthCap * MAIL_CONFIG.budget.warnAt };
  }

  /** priority: 0 אימות · 1 אזהרה רשמית · 2 שבת/חג · 3 שבועי · 4–6 שאר. עדיפות 0–1 רשאיות להשתמש בחלק השמור */
  async canSend(priority: number, now: Date): Promise<{ ok: true } | { ok: false; reason: "day" | "month" | "reserve" }> {
    const s = await this.state(now);
    if (s.month >= s.monthCap) return { ok: false, reason: "month" };
    if (s.day >= s.dayCap) return { ok: false, reason: "day" };
    if (priority > 1 && s.day >= s.reservedFrom) return { ok: false, reason: "reserve" };
    return { ok: true };
  }

  async consume(now: Date): Promise<void> {
    const k = this.keys(now);
    await this.store.incr(k.day, k.key);
  }
}
