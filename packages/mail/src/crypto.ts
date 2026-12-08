/**
 * אסימונים חתומים, הצפנת כתובות וגיבוב – WebCrypto בלבד (רץ זהה ב-Worker וב-Node 22+).
 * הסוד (MAIL_SECRET) מגיע רק מסביבת השרת – לעולם לא בקוד ולא בדפדפן.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export type Keys = { hmac: CryptoKey; aes: CryptoKey };

/** גוזר שני מפתחות נפרדים מהסוד: חתימה והצפנה */
export async function deriveKeys(secret: string): Promise<Keys> {
  if (!secret || secret.length < 24) throw new Error("MAIL_SECRET חסר או קצר מדי (24 תווים לפחות)");
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"]);
  const info = (s: string) => ({ name: "HKDF", hash: "SHA-256", salt: enc.encode("mabachutz-mail-v1"), info: enc.encode(s) });
  const hmac = await crypto.subtle.deriveKey(info("sign"), base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign", "verify"]);
  const aes = await crypto.subtle.deriveKey(info("encrypt"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { hmac, aes };
}

export type TokenPurpose = "confirm" | "manage" | "unsub";
export type TokenPayload = { s: string; p: TokenPurpose; v: number; e?: number };

/** אסימון: payload.signature – בלי מידע אישי בתוכו (רק מזהה מנוי אקראי) */
export async function signToken(keys: Keys, payload: TokenPayload): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", keys.hmac, enc.encode(body)));
  return `${body}.${b64url(sig.slice(0, 18))}`;
}

export async function verifyToken(keys: Keys, token: string, purpose: TokenPurpose | TokenPurpose[], now = Date.now()): Promise<TokenPayload | null> {
  const [body, sig] = token.split(".");
  if (!body || !sig || body.length > 300) return null;
  const want = new Uint8Array(await crypto.subtle.sign("HMAC", keys.hmac, enc.encode(body))).slice(0, 18);
  let got: Uint8Array;
  try { got = fromB64url(sig); } catch { return null; }
  if (got.length !== want.length) return null;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want[i]! ^ got[i]!;
  if (diff !== 0) return null;
  let p: TokenPayload;
  try { p = JSON.parse(dec.decode(fromB64url(body))); } catch { return null; }
  const purposes = Array.isArray(purpose) ? purpose : [purpose];
  if (!purposes.includes(p.p) || typeof p.s !== "string" || typeof p.v !== "number") return null;
  if (p.e !== undefined && now > p.e) return null;
  return p;
}

/** גיבוב קבוע לכתובת – לחיפוש ולמניעת כפילויות בלי לשמור את הכתובת גלויה */
export async function emailHash(keys: Keys, email: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", keys.hmac, enc.encode(`email:${email.trim().toLowerCase()}`));
  return b64url(new Uint8Array(sig));
}

/** גיבוב קצר למזהה לקוח (IP/מכשיר) – להגבלת קצב בלבד, לא נשמר מעבר ליום */
export async function clientHash(keys: Keys, raw: string, day: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", keys.hmac, enc.encode(`client:${day}:${raw}`));
  return b64url(new Uint8Array(sig).slice(0, 12));
}

export async function encrypt(keys: Keys, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, keys.aes, enc.encode(plain)));
  return `${b64url(iv)}.${b64url(ct)}`;
}

export async function decrypt(keys: Keys, box: string): Promise<string> {
  const [iv, ct] = box.split(".");
  if (!iv || !ct) throw new Error("bad box");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64url(iv) as BufferSource }, keys.aes, fromB64url(ct) as BufferSource);
  return dec.decode(pt);
}

/** מזהה אקראי */
export const randomId = (n = 12) => b64url(crypto.getRandomValues(new Uint8Array(n)));
