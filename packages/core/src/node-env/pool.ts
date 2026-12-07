/**
 * מאגר מפתחות עם מעבר אוטומטי: מנסים מפתח, ואם הוא נכשל – עוברים לבא.
 * 429 (מכסה) ← המפתח "נח" לזמן קצוב · 401/403 (לא תקין) ← מושבת עד הפעלה מחדש.
 */
export class KeyError extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

export class KeyPool {
  private until: number[];
  private next = 0;
  constructor(private keys: string[], private cooldownMs = 60_000) { this.until = keys.map(() => 0); }
  get size() { return this.keys.length; }
  get alive() { const n = Date.now(); return this.until.filter((u) => u <= n).length; }

  /** מריץ fn עם המפתחות לפי הסבב, עד שאחד מצליח. אם כולם נכשלו – זורק את השגיאה האחרונה. */
  async use<T>(fn: (key: string) => Promise<T>): Promise<T> {
    let last: unknown = new KeyError(0, "אין מפתחות");
    for (let tried = 0; tried < this.keys.length; tried++) {
      const i = (this.next + tried) % this.keys.length;
      if (this.until[i]! > Date.now()) continue;
      try {
        const r = await fn(this.keys[i]!);
        this.next = (i + 1) % this.keys.length; // פיזור עומס בין המפתחות
        return r;
      } catch (e) {
        last = e;
        const s = e instanceof KeyError ? e.status : 0;
        if (s === 429) this.until[i] = Date.now() + this.cooldownMs;
        else if (s === 401 || s === 403 || s === 400) this.until[i] = Number.POSITIVE_INFINITY;
        else throw e; // שגיאה שלא קשורה למפתח – לא שורפים מפתחות
      }
    }
    throw last;
  }
}
