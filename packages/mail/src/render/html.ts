/**
 * רינדור מייל ל-HTML שמתאים לתוכנות דואר (Gmail, Outlook, Apple Mail, טלפון):
 * טבלאות, סגנון מוטמע בכל אלמנט, RTL מפורש, בלי JavaScript, בלי תמונות חיצוניות, בלי פיקסל מעקב.
 * <style> בראש – רק לשיפורים (טלפון, מצב כהה); בלעדיו המייל עדיין נראה טוב.
 */
import { BASE, FONT, type Palette, palette, rainColor, tempColor } from "../theme.js";
import { MAIL_TEXTS as X } from "../texts.js";
import type { AlertBlock, EmailModel, Section } from "../content/model.js";
import { GLYPH, HL_ICON, MOON } from "./glyphs.js";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const deg = (n: number) => `${n}°`;
/** מספרים, מעלות, אחוזים ושעות בתוך משפט עברי – מבודדים כ-LTR כדי שלא יתהפכו (-1°, 13:00, 9°–15°) */
export const NUM_RE = /(?:(?<=^|[\s(])-)?\d+(?:[.:]\d+)?(?:°|%)?(?:–-?\d+(?:[.:]\d+)?(?:°|%)?)?/g;
const rich = (s: string) => esc(s).replace(NUM_RE, (m) => `<span dir="ltr" style="unicode-bidi:isolate;white-space:nowrap">${m}</span>`);
/** מספרים בכיוון שמאל-לימין בתוך טקסט עברי – טווחים כמו 9°–15° לא מתהפכים */
const num = (s: string) => `<span dir="ltr" style="unicode-bidi:isolate;white-space:nowrap">${esc(s)}</span>`;
const range = (a: number, b: number) => num(`${deg(a)}–${deg(b)}`);

const W = 600;

function disc(code: keyof typeof GLYPH, size: number, night = false): string {
  const g = night && (code === "clear" || code === "partly-cloudy") ? MOON : GLYPH[code];
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td align="center" valign="middle" width="${size}" height="${size}" title="${g.word}" style="width:${size}px;height:${size}px;border-radius:${size / 2}px;background:${g.bg};color:${g.fg};font-family:'Segoe UI Symbol','Apple Symbols',${FONT};font-size:${Math.round(size * 0.5)}px;line-height:${size}px;text-align:center">${g.g}</td></tr></table>`;
}

const link = (url: string, label: string, p: Palette, extra = "") =>
  `<a href="${esc(url)}" style="color:${p.accentInk};text-decoration:none;font-weight:600;${extra}">${esc(label)}&nbsp;←</a>`;

function alertHtml(a: AlertBlock): string {
  const c = a.level === "red" ? BASE.warn.red : a.level === "orange" ? BASE.warn.orange : BASE.warn.yellow;
  const lvl = a.level === "red" ? "אדומה" : a.level === "orange" ? "כתומה" : a.level === "yellow" ? "צהובה" : "";
  return `<tr><td class="px" style="padding:0 32px 16px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;background:#fff7ef;border:1px solid ${c};border-right:5px solid ${c};border-radius:14px">
    <tr><td style="padding:14px 16px;font-family:${FONT};color:${BASE.ink}">
      <div style="font-size:12px;font-weight:700;color:${c};letter-spacing:.02em">${X.email.officialAlert}${lvl ? ` · דרגה ${lvl}` : ""}</div>
      <div style="font-size:17px;font-weight:700;margin:4px 0 6px">${esc(a.title)}</div>
      <div style="font-size:15px;line-height:1.55;white-space:pre-line">${esc(a.text)}</div>
      <div style="font-size:13px;color:${BASE.soft};margin-top:8px">${X.email.officialSource} · <a href="${esc(a.url)}" style="color:${BASE.soft}">לנוסח המלא</a></div>
    </td></tr>
  </table></td></tr>`;
}

const row = (inner: string, pad = "0 32px 20px") => `<tr><td class="px" style="padding:${pad}">${inner}</td></tr>`;
const label = (t: string, p: Palette) => `<div style="font-family:${FONT};font-size:13px;font-weight:600;color:${p.accentInk};letter-spacing:.02em;margin:0 0 10px">${esc(t)}</div>`;

function section(s: Section, p: Palette): string {
  switch (s.type) {
    case "hero": {
      if (s.compact) {
        return row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td valign="middle" style="font-family:${FONT};color:${BASE.ink}">
            <a href="${esc(s.link)}" style="color:${BASE.ink};text-decoration:none"><span style="font-size:16px;font-weight:600">${esc(s.place)}</span></a>
            <span style="font-size:16px;color:${BASE.soft}">&nbsp;·&nbsp;${range(s.min, s.max)}</span>
            <div style="font-size:14px;color:${BASE.soft};line-height:1.5;margin-top:2px">${rich(s.sentence)}</div>
          </td>
          <td width="44" valign="middle" align="left">${disc(s.code, 36)}</td></tr></table>`);
      }
      return row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" style="border-collapse:separate;background:${p.soft};border:1px solid ${p.softLine};border-radius:18px">
        <tr><td style="padding:20px 22px 18px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td valign="top" style="font-family:${FONT};color:${BASE.ink}">
              <div style="font-size:14px;color:${BASE.soft}">${esc(s.label)} · ${esc(s.place)}</div>
              <div class="hero-big" style="font-size:46px;line-height:1.1;font-weight:300;letter-spacing:-.02em;margin:6px 0 2px;color:${BASE.ink}">${range(s.min, s.max)}</div>
              ${s.feel ? `<div style="font-size:14px;color:${BASE.soft}">${X.email.feels} ${range(s.feel.min, s.feel.max)}</div>` : ""}
            </td>
            <td width="76" valign="top" align="left">${disc(s.code, 64)}<div style="font-family:${FONT};font-size:12px;color:${BASE.soft};text-align:center;margin-top:6px">${GLYPH[s.code].word}</div></td>
          </tr></table>
          <div style="font-family:${FONT};font-size:17px;line-height:1.55;color:${BASE.ink};margin-top:12px">${rich(s.sentence)}</div>
          <div style="font-family:${FONT};font-size:14px;margin-top:10px">${link(s.link, X.email.seeMap, p)}</div>
        </td></tr></table>`);
    }
    case "compare": {
      const arrow = s.diff < 0 ? "↓" : "↑";
      const c = s.diff < 0 ? "#2b6aa3" : "#a94b23";
      return row(`<div style="font-family:${FONT};font-size:15px;color:${BASE.ink}"><span style="display:inline-block;width:22px;height:22px;line-height:22px;text-align:center;border-radius:11px;background:${c}1a;color:${c};font-weight:700">${arrow}</span>&nbsp; ${X.email.vsYesterday}: ${rich(s.text)}</div>`, "0 32px 18px");
    }
    case "advice": {
      const items = s.items.map((i, k) => `<tr><td style="padding:${k ? "12px" : "0"} 0 0;${k ? `border-top:1px solid ${BASE.line};` : ""}font-family:${FONT}">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td width="4" style="width:4px;background:${p.accent};border-radius:2px">&nbsp;</td>
          <td style="padding:0 12px 12px 0">
            <div style="font-size:13px;font-weight:600;color:${p.accentInk}">${esc(i.title)}</div>
            <div style="font-size:16px;line-height:1.5;color:${BASE.ink};margin-top:2px">${rich(i.text)}</div>
            ${i.link ? `<div style="font-size:13px;margin-top:4px">${link(i.link, X.email.askAdvisor, p, "font-weight:500")}</div>` : ""}
          </td></tr></table></td></tr>`).join("");
      return row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${items}</table>`);
    }
    case "parts": {
      if (s.parts.length <= 4) {
        const w = Math.floor(100 / s.parts.length);
        const cells = s.parts.map((x) => `<td width="${w}%" align="center" valign="top" style="padding:12px 4px;font-family:${FONT};text-align:center">
          <div style="font-size:13px;color:${BASE.soft}">${esc(x.label)}</div>
          <div style="margin:8px auto 6px;width:36px">${disc(x.code, 36, x.night)}</div>
          <div style="font-size:22px;font-weight:400;color:${BASE.ink}">${num(deg(x.t))}</div>
          <div style="font-size:12px;color:${BASE.soft}">${X.email.feels} ${num(deg(x.feel))}</div>
          ${x.rainProb >= 20 ? `<div style="font-size:12px;color:#2a5f8d;font-weight:600;margin-top:2px">☂&#xFE0E; ${num(`${x.rainProb}%`)}</div>` : ""}
        </td>`).join("");
        return row(`${label(s.title, p)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;border:1px solid ${BASE.line};border-radius:16px"><tr>${cells}</tr></table>`);
      }
      const rows = s.parts.map((x, k) => `<tr>
        <td style="padding:9px 14px;font-family:${FONT};font-size:15px;color:${BASE.ink};${k ? `border-top:1px solid ${BASE.line}` : ""}">${esc(x.label)}</td>
        <td width="34" style="padding:6px 0;${k ? `border-top:1px solid ${BASE.line}` : ""}">${disc(x.code, 28, x.night)}</td>
        <td width="56" align="left" style="padding:9px 8px;font-family:${FONT};font-size:17px;color:${BASE.ink};${k ? `border-top:1px solid ${BASE.line}` : ""}">${num(deg(x.t))}</td>
        <td width="76" align="left" style="padding:9px 14px 9px 4px;font-family:${FONT};font-size:13px;color:${x.rainProb >= 20 ? "#2a5f8d" : BASE.faint};${k ? `border-top:1px solid ${BASE.line}` : ""}">${x.rainProb >= 20 ? `☂&#xFE0E; ${num(`${x.rainProb}%`)}` : `${X.email.feels} ${num(deg(x.feel))}`}</td>
      </tr>`).join("");
      return row(`${label(s.title, p)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;border:1px solid ${BASE.line};border-radius:16px">${rows}</table>`);
    }
    case "rain": {
      const H = 46;
      const bars = s.hours.map((h, i) => {
        const bh = Math.max(2, Math.round((h.prob / 100) * H));
        return `<td align="center" valign="bottom" style="padding:0 1px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="${H - bh}" style="height:${H - bh}px;font-size:0;line-height:0">&nbsp;</td></tr>
          <tr><td height="${bh}" style="height:${bh}px;background:${rainColor(h.prob)};border-radius:3px 3px 0 0;font-size:0;line-height:0">&nbsp;</td></tr></table>
          <div style="font-family:${FONT};font-size:10px;color:${/^\d/.test(h.label) ? BASE.faint : BASE.soft};margin-top:3px;white-space:nowrap">${!/^\d/.test(h.label) || (i % 2 === 0 && /^\d/.test(s.hours[i - 1]?.label ?? "0") && /^\d/.test(s.hours[i + 1]?.label ?? "0")) ? esc(h.label) : "&nbsp;"}</div></td>`;
      }).join("");
      return row(`${label(s.title, p)}
        <div style="font-family:${FONT};font-size:16px;color:${BASE.ink};margin:-4px 0 10px">${rich(s.text)}</div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed"><tr>${bars}</tr></table>
        <div style="font-family:${FONT};font-size:12px;color:${BASE.faint};margin-top:4px">סיכוי לגשם לפי שעה · ${link(s.link, X.email.seeRain, p, "font-weight:500")}</div>`);
    }
    case "days": {
      const span = Math.max(1, s.scale.max - s.scale.min);
      const rows = s.rows.map((d, k) => {
        const a = Math.round(((d.min - s.scale.min) / span) * 100), b = Math.round(((d.max - s.scale.min) / span) * 100);
        const bar = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed"><tr>
          ${a > 0 ? `<td width="${a}%" style="font-size:0;line-height:0">&nbsp;</td>` : ""}
          <td width="${Math.max(6, b - a)}%" height="8" style="height:8px;border-radius:4px;background:${tempColor((d.min + d.max) / 2)};background-image:linear-gradient(to left,${tempColor(d.min)},${tempColor(d.max)});font-size:0;line-height:0">&nbsp;</td>
          ${b < 100 ? `<td width="${100 - Math.max(b, a + 6)}%" style="font-size:0;line-height:0">&nbsp;</td>` : ""}
        </tr></table>`;
        const bt = k ? `border-top:1px solid ${BASE.line};` : "";
        const noteColor = d.mark === "rain" ? "#2a5f8d" : d.mark === "hot" ? "#a94b23" : BASE.soft;
        return `<tr>
          <td width="78" style="padding:10px 0;${bt}font-family:${FONT}"><a href="${esc(d.link)}" style="color:${BASE.ink};text-decoration:none;font-size:15px;font-weight:600">${esc(d.label)}</a>
            <div style="font-size:12px;color:${noteColor}">${esc(d.note)}</div></td>
          <td width="36" style="padding:8px 0;${bt}">${disc(d.code, 28)}</td>
          <td width="34" align="center" style="padding:10px 2px;${bt}font-family:${FONT};font-size:15px;color:${BASE.soft}">${num(deg(d.min))}</td>
          <td style="padding:10px 6px;${bt}">${bar}</td>
          <td width="34" align="center" style="padding:10px 2px;${bt}font-family:${FONT};font-size:15px;font-weight:600;color:${BASE.ink}">${num(deg(d.max))}</td>
        </tr>`;
      }).join("");
      return row(`${label(s.title, p)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>
        <div style="font-family:${FONT};font-size:12px;color:${BASE.faint};margin-top:6px">מינימום · טווח היום · מקסימום. לחיצה על יום פותחת אותו במפה.</div>`);
    }
    case "highlights": {
      const items = s.items.map((i) => {
        const ic = HL_ICON[i.icon] ?? HL_ICON.info!;
        return `<tr><td width="26" valign="top" style="padding:5px 0;font-family:'Segoe UI Symbol',${FONT};font-size:15px;color:${ic.fg};text-align:center">${ic.g}</td>
          <td style="padding:5px 8px 5px 0;font-family:${FONT};font-size:16px;line-height:1.5;color:${BASE.ink}">${rich(i.text)}</td></tr>`;
      }).join("");
      return row(`${label(s.title, p)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${items}</table>`);
    }
    case "times": {
      return row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;background:${BASE.surface2};border-radius:16px"><tr>
        <td style="padding:14px 18px;font-family:${FONT};color:${BASE.ink}"><div style="font-size:13px;color:${BASE.soft}">${esc(s.title)} · ${esc(s.note)}</div></td>
        <td align="center" style="padding:14px 8px;font-family:${FONT}"><div style="font-size:12px;color:${BASE.soft}">${X.email.candles}</div><div style="font-size:20px;color:${BASE.ink}">${num(s.in)}</div></td>
        <td align="center" style="padding:14px 18px 14px 8px;font-family:${FONT}"><div style="font-size:12px;color:${BASE.soft}">${X.email.havdalah}</div><div style="font-size:20px;color:${BASE.ink}">${num(s.out)}</div></td>
      </tr></table>`);
    }
    case "events": {
      const cards = s.items.map((e) => {
        const c = e.severity === 3 ? "#c25a12" : e.severity === 2 ? p.accent : BASE.soft;
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;background:${p.soft};border:1px solid ${p.softLine};border-right:4px solid ${c};border-radius:14px;margin:0 0 12px"><tr><td style="padding:14px 16px;font-family:${FONT};color:${BASE.ink}">
          <div style="font-size:18px;font-weight:600;line-height:1.35">${esc(e.what)}</div>
          <div style="font-size:14px;color:${BASE.soft};margin:3px 0 8px">${rich(e.when)}${e.when ? " · " : ""}${esc(e.where)}</div>
          <div style="font-size:15px;line-height:1.5">${rich(e.why)}</div>
          ${e.action ? `<div style="font-size:15px;line-height:1.5;margin-top:4px"><span style="color:${p.accentInk};font-weight:600">${X.email.doWhat}:</span> ${rich(e.action)}</div>` : ""}
          <div style="font-size:13px;margin-top:8px">${link(e.link.url, e.link.label, p, "font-weight:500")}</div>
        </td></tr></table>`;
      }).join("");
      return row(cards, "0 32px 8px");
    }
    case "text":
      return row(`<div style="font-family:${FONT};font-size:${s.muted ? 13 : 16}px;line-height:1.6;color:${s.muted ? BASE.soft : BASE.ink}">${rich(s.text)}</div>`, s.muted ? "0 32px 16px" : "0 32px 18px");
    case "button":
      return row(`<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr>
        <td align="center" bgcolor="${BASE.accent}" style="border-radius:12px;background:${BASE.accent}">
          <a href="${esc(s.url)}" style="display:inline-block;padding:13px 26px;font-family:${FONT};font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:12px">${esc(s.label)}</a>
        </td>
        ${s.secondary ? `<td style="padding-right:18px;font-family:${FONT};font-size:15px">${link(s.secondary.url, s.secondary.label, p)}</td>` : ""}
      </tr></table>`, "4px 32px 24px");
    case "divider":
      return row(`<div style="height:1px;line-height:1px;font-size:0;background:${BASE.line}">&nbsp;</div>`, "0 32px 16px");
  }
}

export function renderHtml(m: EmailModel): string {
  const p = palette(m.tone);
  const body = m.sections.map((s) => section(s, p)).join("\n");
  const pre = esc(m.preheader) + "&#847;&zwnj;&nbsp;".repeat(40);
  const footer = m.footer
    ? `<a href="${esc(m.footer.manage)}" style="color:${BASE.soft};text-decoration:underline">${X.email.footerManage}</a> &nbsp;·&nbsp; <a href="${esc(m.footer.unsub)}" style="color:${BASE.soft};text-decoration:underline">${X.email.footerUnsub}</a>`
    : "";
  return `<!doctype html>
<html lang="he" dir="rtl" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(m.subject)}</title>
<style>
  body{margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
  table{border-collapse:collapse}
  a{color:inherit}
  @media (max-width:620px){
    .container{width:100%!important}
    .outer{padding:10px 8px!important}
    .px{padding-left:18px!important;padding-right:18px!important}
    .hero-big{font-size:40px!important}
    .title{font-size:24px!important}
  }
  @media (prefers-color-scheme:dark){
    .bg{background:#0e0f12!important}
    .sheet{background:#17181c!important;border-color:#2d2f35!important}
    .card{background:#1f2025!important;border-color:#2d2f35!important}
    .bg div,.bg td,.bg span{color:#f2f2f0!important}
    .bg a{color:#f2f2f0!important}
    .band{background:#1f2025!important}
  }
</style>
</head>
<body class="bg" style="margin:0;padding:0;background:${p.canvas}" dir="rtl">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${pre}</div>
<table role="presentation" class="bg" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${p.canvas}" dir="rtl">
<tr><td class="outer" align="center" style="padding:28px 12px">
  <table role="presentation" class="container sheet" width="${W}" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="width:${W}px;max-width:${W}px;background:#ffffff;border:1px solid ${p.softLine};border-radius:24px;border-collapse:separate;overflow:hidden">
    <tr><td class="band" style="background:${p.band};padding:0;height:5px;font-size:0;line-height:0;border-radius:24px 24px 0 0">&nbsp;</td></tr>
    <tr><td class="px" style="padding:22px 32px 6px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="font-family:${FONT};font-size:13px;font-weight:600;color:${p.accentInk};letter-spacing:.03em">${esc(m.series)}</td>
        <td align="left" style="font-family:${FONT};font-size:16px;font-weight:700;color:${BASE.ink};letter-spacing:-.01em">${esc(X.brand)}</td>
      </tr></table>
    </td></tr>
    <tr><td class="px" style="padding:10px 32px 18px;font-family:${FONT}">
      ${m.dateLine ? `<div style="font-size:13px;color:${BASE.soft}">${esc(m.dateLine)}</div>` : ""}
      <div style="font-size:16px;color:${BASE.ink};margin-top:10px">${esc(m.greeting)}</div>
      <div class="title" style="font-size:28px;line-height:1.25;font-weight:500;letter-spacing:-.02em;color:${BASE.ink};margin-top:4px">${rich(m.title)}</div>
    </td></tr>
    ${m.alerts.map(alertHtml).join("\n")}
    ${body}
    <tr><td class="px" style="padding:6px 32px 26px;font-family:${FONT};font-size:12px;line-height:1.7;color:${BASE.soft};border-top:1px solid ${BASE.line}">
      <div style="height:16px;line-height:16px;font-size:0">&nbsp;</div>
      ${m.source ? `<div>${rich(m.source)}</div>` : ""}
      ${m.footer ? `<div>${X.email.footerWhy}</div><div style="margin-top:6px">${footer}</div>` : ""}
      <div style="margin-top:6px;color:${BASE.faint}">${esc(X.brand)} · ${X.email.footerFree}</div>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
