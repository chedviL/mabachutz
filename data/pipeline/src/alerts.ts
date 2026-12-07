/**
 * אזהרות רשמיות (spec 10.11) – מתאם ל-RSS הציבורי של השירות המטאורולוגי.
 * הנוסח נשמר כלשונו (כלל 7). אנחנו רק מחלצים רמה (צהובה/כתומה/אדומה) וסוף תוקף, אם הם כתובים במפורש.
 * כשל ← alertsOk=false, והממשק אומר "אזהרות רשמיות לא זמינות כרגע" – לעולם לא שתיקה.
 */
import type { Alert } from "@mabachutz/core";
import { ilToDate } from "@mabachutz/core";

export const ALERTS_RSS = "https://ims.gov.il/sites/default/files/ims_data/rss/alert/rssAlert_general_country_he.xml";
export const ALERTS_PAGE = "https://ims.gov.il/he/IMSWarnings";

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const strip = (s: string) => decode(s).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const tag = (item: string, name: string) => item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? "";

export function levelOf(text: string): Alert["level"] {
  if (/אדומה/.test(text)) return "red";
  if (/כתומה/.test(text)) return "orange";
  if (/צהובה/.test(text)) return "yellow";
  return null;
}

/** "עד 08/12 ב-10" ← ISO. השנה – הקרובה ביותר לזמן הפרסום (מעבר שנה בדצמבר־ינואר) */
export function untilOf(text: string, published: Date): string | null {
  const m = text.match(/עד\s+(\d{1,2})\/(\d{1,2})\s+ב-?\s?(\d{1,2})(?::(\d{2}))?/);
  if (!m) return null;
  const [, d, mo, h, mi] = m;
  const y = published.getUTCFullYear();
  const cands = [y - 1, y, y + 1].map((yy) => ilToDate(`${yy}-${mo!.padStart(2, "0")}-${d!.padStart(2, "0")}`, Number(h) % 24, Number(mi ?? 0)));
  const best = cands.sort((a, b) => Math.abs(a.getTime() - published.getTime()) - Math.abs(b.getTime() - published.getTime()))[0]!;
  return Number.isFinite(best.getTime()) ? best.toISOString() : null;
}

export function parseAlerts(xml: string, now: Date): Alert[] {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]!);
  const out: Alert[] = [];
  for (const it of items) {
    const title = strip(tag(it, "title"));
    const text = strip(tag(it, "description"));
    const pub = new Date(strip(tag(it, "pubDate")) || now.toISOString());
    if (!title && !text) continue;
    const until = untilOf(text, pub);
    if (until && Date.parse(until) < now.getTime()) continue; // פג תוקף
    out.push({
      id: `ims-${pub.getTime()}-${out.length}`,
      title, text, level: levelOf(text), until,
      updated: Number.isFinite(pub.getTime()) ? pub.toISOString() : now.toISOString(),
      source: "ims", url: ALERTS_PAGE,
    });
  }
  // החמורה קודם
  const rank = { red: 0, orange: 1, yellow: 2 } as const;
  return out.sort((a, b) => (a.level ? rank[a.level] : 3) - (b.level ? rank[b.level] : 3));
}

export async function fetchAlerts(now: Date): Promise<Alert[]> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(ALERTS_RSS, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "mabachutz-weather/1.0" } });
      if (!r.ok) throw new Error(`IMS RSS ${r.status}`);
      const xml = await r.text();
      if (!/<rss|<channel/.test(xml)) throw new Error("IMS RSS: not RSS");
      return parseAlerts(xml, now);
    } catch (e) { last = e; await new Promise((res) => setTimeout(res, 1500 * (i + 1))); }
  }
  throw last;
}
