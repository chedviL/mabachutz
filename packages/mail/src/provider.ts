/**
 * ספק שליחת מיילים – מאחורי ממשק אחד. החלפת ספק = מתאם אחד (כמו ספק ה-AI ביועץ).
 * fetch בלבד – רץ ב-Worker וב-Node. מפתחות רק מהסביבה.
 */
export type OutMail = {
  to: string;
  from: string;
  fromName: string;
  replyTo?: string | undefined;
  subject: string;
  html: string;
  text: string;
  /** כולל List-Unsubscribe ו-List-Unsubscribe-Post (ביטול בלחיצה, RFC 8058) */
  headers: Record<string, string>;
  /** תיוג לסטטיסטיקה אצל הספק – סוג המייל בלבד, בלי מזהה */
  tag?: string | undefined;
};

export type SendResult =
  | { ok: true; id: string }
  /** permanent = הכתובת לא תקינה/נדחתה – לא לנסות שוב. otherwise = תקלה זמנית (429/5xx/רשת) */
  | { ok: false; permanent: boolean; error: string; status?: number | undefined };

export interface MailProvider {
  id: string;
  send(m: OutMail): Promise<SendResult>;
}

const classify = (status: number) => status === 429 || status >= 500 ? false : status >= 400;

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<{ status: number; json: Record<string, unknown> | null; text: string }> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15_000);
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: ctl.signal });
    const text = await r.text();
    let json: Record<string, unknown> | null = null;
    try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text };
  } finally { clearTimeout(t); }
}

/** Resend – https://resend.com/docs/api-reference/emails/send-email */
export class ResendProvider implements MailProvider {
  id = "resend";
  constructor(private apiKey: string) {}
  async send(m: OutMail): Promise<SendResult> {
    try {
      const r = await post("https://api.resend.com/emails", { authorization: `Bearer ${this.apiKey}` }, {
        from: `${m.fromName} <${m.from}>`, to: [m.to], subject: m.subject, html: m.html, text: m.text, headers: m.headers,
        ...(m.replyTo ? { reply_to: m.replyTo } : {}), ...(m.tag ? { tags: [{ name: "kind", value: m.tag }] } : {}),
      });
      if (r.status >= 200 && r.status < 300) return { ok: true, id: String(r.json?.id ?? "") };
      return { ok: false, permanent: classify(r.status), status: r.status, error: String(r.json?.message ?? r.text).slice(0, 200) };
    } catch (e) {
      return { ok: false, permanent: false, error: (e as Error).message };
    }
  }
}

/** Brevo – https://developers.brevo.com/reference/sendtransacemail (במסלול החינמי מתווסף "Sent with Brevo") */
export class BrevoProvider implements MailProvider {
  id = "brevo";
  constructor(private apiKey: string) {}
  async send(m: OutMail): Promise<SendResult> {
    try {
      const r = await post("https://api.brevo.com/v3/smtp/email", { "api-key": this.apiKey, accept: "application/json" }, {
        sender: { name: m.fromName, email: m.from }, to: [{ email: m.to }], subject: m.subject, htmlContent: m.html, textContent: m.text, headers: m.headers,
        ...(m.replyTo ? { replyTo: { email: m.replyTo } } : {}), ...(m.tag ? { tags: [m.tag] } : {}),
      });
      if (r.status >= 200 && r.status < 300) return { ok: true, id: String(r.json?.messageId ?? "") };
      return { ok: false, permanent: classify(r.status), status: r.status, error: String(r.json?.message ?? r.text).slice(0, 200) };
    } catch (e) {
      return { ok: false, permanent: false, error: (e as Error).message };
    }
  }
}

/**
 * "תיבת יציאה" – ספק בדיקות: לא שולח כלום. שומר בזיכרון ואופציונלית כותב לקבצים (בפיתוח: data/mail/outbox).
 * ברירת המחדל כשאין ספק מוגדר – כך אי אפשר לשלוח בטעות לאנשים אמיתיים.
 */
export class OutboxProvider implements MailProvider {
  id = "outbox";
  sent: (OutMail & { id: string; at: string })[] = [];
  constructor(private write?: (name: string, m: OutMail) => void | Promise<void>, private failWith?: (m: OutMail) => SendResult | null) {}
  async send(m: OutMail): Promise<SendResult> {
    const f = this.failWith?.(m);
    if (f) return f;
    const id = `outbox-${this.sent.length + 1}-${Date.now().toString(36)}`;
    const at = new Date().toISOString();
    this.sent.push({ ...m, id, at });
    await this.write?.(`${at.replace(/[:.]/g, "-")}-${m.tag ?? "mail"}-${id}`, m);
    return { ok: true, id };
  }
}

/** מגביל נמענים: כל מייל לכתובת שאינה ברשימה המאושרת נחסם (שליחות בדיקה מהמעבדה) */
export class AllowlistProvider implements MailProvider {
  id: string;
  constructor(private inner: MailProvider, private allow: string[]) { this.id = inner.id; }
  send(m: OutMail): Promise<SendResult> {
    if (!this.allow.map((a) => a.trim().toLowerCase()).includes(m.to.trim().toLowerCase()))
      return Promise.resolve({ ok: false, permanent: true, error: "הכתובת לא ברשימת הבדיקה המאושרת (MAIL_TEST_TO)" });
    return this.inner.send(m);
  }
}

/** שליחה עם ניסיונות חוזרים לתקלות זמניות בלבד */
export async function sendWithRetry(p: MailProvider, m: OutMail, attempts: number, baseDelayMs: number, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<SendResult & { attempts: number }> {
  let last: SendResult = { ok: false, permanent: false, error: "no attempt" };
  for (let i = 1; i <= attempts; i++) {
    last = await p.send(m);
    if (last.ok || last.permanent) return { ...last, attempts: i };
    if (i < attempts) await sleep(baseDelayMs * 2 ** (i - 1));
  }
  return { ...last, attempts };
}
