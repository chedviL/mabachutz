/**
 * גרסה חדשה של האתר: דף שנשאר פתוח ממשיך להריץ את הקוד הישן, ולכן היועץ עונה לפי הכללים הישנים.
 * בודקים כל 5 דקות ובחזרה ללשונית אם index.html מצביע על קובץ קוד אחר. אם כן – בשאלה הבאה
 * הדף נטען מחדש והשאלה נשלחת שוב אחרי הטעינה. השיחה (localStorage) והמקום (כתובת) נשמרים.
 */
const KEY = "mb.pendingAsk";
/** קובץ הכניסה (script type=module) – שמו כולל גיבוב שמשתנה בכל בנייה */
const ENTRY = /<script[^>]*type="module"[^>]*src="[^"]*?(assets\/[\w.-]+\.js)"/;
const current = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.src ?? null;
let isNew = false;

async function check(): Promise<void> {
  if (!current || isNew) return;
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}?v=${Date.now()}`, { cache: "no-store" });
    const m = (await r.text()).match(ENTRY);
    if (m?.[1] && !current.endsWith(m[1])) isNew = true;
  } catch { /* בלי רשת – ננסה שוב בפעם הבאה */ }
}

export function startVersionWatch(): void {
  if (import.meta.env.DEV || !current) return;
  setInterval(() => void check(), 5 * 60_000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void check(); });
}

/** לפני שליחת שאלה: אם יש גרסה חדשה – טוענים מחדש, והשאלה תישלח אחרי הטעינה */
export function reloadForNewVersion(q: string): boolean {
  if (!isNew) return false;
  try { sessionStorage.setItem(KEY, q); } catch { return false; }
  location.reload();
  return true;
}

/** אחרי טעינה: שאלה שחיכתה לגרסה החדשה */
export function takePendingAsk(): string | null {
  try {
    const q = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return q;
  } catch { return null; }
}
