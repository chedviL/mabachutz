/** גרסת טקסט פשוט – לכל תוכנת דואר, לקוראי מסך ולתצוגה מקדימה. אותו מודל, אותם מספרים. */
import type { EmailModel, Section } from "../content/model.js";
import { MAIL_TEXTS as X } from "../texts.js";
import { GLYPH } from "./glyphs.js";

const LRI = "⁦", PDI = "⁩";
const NUM_RE = /(?:(?<=^|[\s(])-)?\d+(?:[.:]\d+)?(?:°|%)?(?:–-?\d+(?:[.:]\d+)?(?:°|%)?)?/g;
/** בטקסט פשוט: בידוד כיווני סביב מספרים, כמו ב-HTML */
const iso = (s: string) => s.split(/(https?:\/\/\S+)/).map((part, i) => (i % 2 ? part : part.replace(NUM_RE, (m) => `${LRI}${m}${PDI}`))).join("");
const n = (s: string) => s;
const rng = (a: number, b: number) => n(`${a}°–${b}°`);

function sec(s: Section): string {
  switch (s.type) {
    case "hero":
      return s.compact
        ? `${s.place} · ${rng(s.min, s.max)} · ${s.sentence}\n${s.link}`
        : `${s.label} · ${s.place}\n${rng(s.min, s.max)} · ${GLYPH[s.code].word}${s.feel ? ` · ${X.email.feels} ${rng(s.feel.min, s.feel.max)}` : ""}\n${s.sentence}\n${X.email.seeMap}: ${s.link}`;
    case "compare": return `${X.email.vsYesterday}: ${s.text}`;
    case "advice": return s.items.map((i) => `• ${i.title}: ${i.text}`).join("\n");
    case "parts": return `${s.title}\n${s.parts.map((p) => `  ${p.label}: ${n(`${p.t}°`)}, ${X.email.feels} ${n(`${p.feel}°`)}${p.rainProb >= 20 ? `, גשם ${n(`${p.rainProb}%`)}` : ""}`).join("\n")}`;
    case "rain": return `${s.title}: ${s.text}\n${s.link}`;
    case "days": return `${s.title}\n${s.rows.map((d) => `  ${d.label}: ${rng(d.min, d.max)} · ${d.note}`).join("\n")}`;
    case "highlights": return `${s.title}\n${s.items.map((i) => `  • ${i.text}`).join("\n")}`;
    case "times": return `${s.title} (${s.note}): ${X.email.candles} ${n(s.in)} · ${X.email.havdalah} ${n(s.out)}`;
    case "events": return s.items.map((e) => `■ ${e.what}\n  ${e.when}${e.when ? " · " : ""}${e.where}\n  ${e.why}${e.action ? `\n  ${X.email.doWhat}: ${e.action}` : ""}\n  ${e.link.url}`).join("\n\n");
    case "text": return s.text;
    case "button": return `${s.label}: ${s.url}${s.secondary ? `\n${s.secondary.label}: ${s.secondary.url}` : ""}`;
    case "divider": return "—";
  }
}

export function renderText(m: EmailModel): string {
  const out: string[] = [`${m.series} · ${X.brand}`, m.dateLine, "", m.greeting, m.title, ""];
  for (const a of m.alerts) out.push(`!! ${X.email.officialAlert}: ${a.title}`, a.text, `${X.email.officialSource}: ${a.url}`, "");
  for (const s of m.sections) out.push(sec(s), "");
  if (m.source) out.push(m.source);
  if (m.footer) out.push(X.email.footerWhy, `${X.email.footerManage}: ${m.footer.manage}`, `${X.email.footerUnsub}: ${m.footer.unsub}`);
  return iso(out.join("\n")).replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
