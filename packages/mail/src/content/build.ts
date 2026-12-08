/**
 * בניית תוכן המיילים – דטרמיניסטית, מאותם קבצי תא ואותם חישובים של כרטיסי האתר (core/rules, סעיף 10).
 * אין כאן AI ואין המצאת מספרים: כל מספר נלקח מהתא, מעוגל בלבד.
 */
import {
  activityWindows, addDays, type Alert, type Cell, CLOTHING_LABEL, type ClosedWindow, clothingFor, type Day, daySentence,
  dayParts, hebDayName, type Hour, hhmm, ilParts, ilToDate, rainEpisodes, trends, TZ, vsYesterday,
} from "@mabachutz/core";
import { timesNear, windowDates, windowLabel } from "../calendar.js";
import { atWhen, type WxEvent } from "../changes.js";
import type { AnyMailKind, MailKind, MailPlace, MailPrefs } from "../contracts.js";
import { siteLink } from "../links.js";
import { MAIL_TEXTS as X } from "../texts.js";
import type { Tone } from "../theme.js";
import type { AlertBlock, EmailModel, Section } from "./model.js";

export type PlaceWx = { place: MailPlace; cell: Cell | null; coords: { lat: number; lon: number } };
export type BuildInput = {
  now: Date;
  siteUrl: string;
  name: string | null;
  prefs: MailPrefs;
  places: PlaceWx[];
  /** זמן הריצה של הנתונים – לשורת המקור */
  run: string;
  alerts: Alert[];
  footer: { manage: string; unsub: string } | null;
};

const r = Math.round;
const dateFmt = new Intl.DateTimeFormat("he-IL", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const shortFmt = new Intl.DateTimeFormat("he-IL", { timeZone: TZ, day: "numeric", month: "numeric" });
export const dateLine = (d: Date) => dateFmt.format(d);
const dayDate = (date: string) => ilToDate(date, 12);

function sourceLine(run: string): string {
  const d = new Date(run);
  return X.email.source(`${shortFmt.format(d)} ${hhmm(run)}`);
}

const hoursOf = (cell: Cell, date: string, from = 0, to = 24) =>
  cell.hourly.filter((h) => { const p = ilParts(new Date(h.at)); return p.date === date && p.hour >= from && p.hour < to; });

const hoursBetween = (cell: Cell, fromMs: number, toMs: number) => cell.hourly.filter((h) => { const t = Date.parse(h.at); return t >= fromMs && t < toMs; });

const isWet = (d: Pick<Day, "rainProb" | "rainSum">) => d.rainProb >= 50 && d.rainSum >= 1;

/** אווירת המייל – אותן משפחות של האתר (data-wx) */
export function toneFor(d: Pick<Day, "max" | "rainProb" | "rainSum" | "code">): Tone {
  if (d.code === "dust") return "dust";
  if (isWet(d) || ["rain", "heavy-rain", "thunder", "light-rain"].includes(d.code)) return "rain";
  if (d.max >= 30) return "hot";
  if (d.max < 14) return "cold";
  if (d.code === "cloudy" || d.code === "fog") return "cloudy";
  return "sunny";
}

function alertBlocks(alerts: Alert[], now: Date): AlertBlock[] {
  return alerts
    .filter((a) => !a.until || Date.parse(a.until) > now.getTime())
    .map((a) => ({ title: a.title, text: a.text, level: a.level, url: a.url, until: a.until }));
}

const partWord = (label: string) => (label === "בוקר" ? "בבוקר" : label === "צהריים" ? "בצהריים" : label === "ערב" ? "בערב" : "אחה\"צ");

/** מילה קצרה לנושא המייל */
function shortFor(cell: Cell, date: string, wear: string): string {
  const parts = dayParts(cell.hourly, date);
  const wet = parts.filter((p) => p.rainProb >= 50);
  if (wet.length >= 3) return "גשם לאורך היום";
  if (wet.length) return `גשם ${wet.map((p) => partWord(p.label)).join(" ו")}`;
  return wear;
}

function takeItems(items: string[]): string | null {
  const t: string[] = [];
  if (items.includes("umbrella")) t.push("מטריה");
  if (items.includes("sun-hat")) t.push("כובע ומסנן קרינה");
  if (items.includes("layers")) t.push("שכבה להוריד בצהריים");
  return t.length ? t.join(" · ") : null;
}

function tipFor(cell: Cell, date: string, prefs: MailPrefs, place: string, base: string, kind: AnyMailKind): Section & { type: "advice" } | null {
  const acts = prefs.profile.activities?.length ? prefs.profile.activities : ["walk" as const];
  const items: (Section & { type: "advice" })["items"] = [];
  for (const a of acts) {
    const w = activityWindows(cell.hourly, a, date)[0];
    const title = a === "walk" ? "להליכה" : a === "laundry" ? "כביסה" : "לשבת בחוץ";
    const link = siteLink(base, { place: { name: place, ...cellPos(cell) }, at: dayDate(date).toISOString(), m: kind, q: a === "walk" ? `מתי הכי כדאי לצאת להליכה ב${place}?` : a === "laundry" ? `אפשר לתלות כביסה ב${place}?` : `מתי נעים לשבת בחוץ ב${place}?` });
    if (w) items.push({ key: a === "laundry" ? "laundry" : "walk", title, text: `${w.from}–${w.to} · ${w.why}`, link });
    // בלי חלון טוב: מי שבחר את הפעילות במפורש – משפט אחד ברור; ברירת המחדל (הליכה) – לא מוסיפים רעש
    else if (prefs.profile.activities?.includes(a)) items.push({ key: a === "laundry" ? "laundry" : "walk", title, text: a === "laundry" ? "לא יום לכביסה בחוץ" : a === "walk" ? "אין היום שעה נוחה להליכה בחוץ" : "לא יום לשבת בחוץ", link });
  }
  return items.length ? { type: "advice", items } : null;
}

const cellPos = (c: Cell) => ({ lat: c.lat, lon: c.lon });

const DAY_SHORT = ["יום א׳", "יום ב׳", "יום ג׳", "יום ד׳", "יום ה׳", "יום ו׳", "שבת"];

function rainSection(cell: Cell, fromMs: number, toMs: number, place: PlaceWx, base: string, kind: AnyMailKind, now: Date): Section | null {
  const hs = hoursBetween(cell, fromMs, toMs);
  const eps = rainEpisodes(hs);
  const maxProb = Math.max(0, ...hs.map((h) => h.rainProb));
  if (!eps.length && maxProb < 40) return null;
  const today = ilParts(now).date;
  // "בליל שבת מ-01:00 עד 10:00" – תמיד עם היום, ולילה לפי הערב שלפניו
  const text = eps.length
    ? eps.slice(0, 3).map((e) => `${atWhen(e.from, today)} עד ${hhmm(e.to)}${e.mm >= 1 ? ` (כ-${r(e.mm)} מ"מ)` : ""}`).join(" · ")
    : `סיכוי לגשם עד ${r(maxProb)}%`;
  // בציר: שעה, ובמעבר יום – שם היום (כדי שיהיה ברור איפה "עכשיו" נגמר)
  let lastDate = "";
  const bars = hs.filter((_, i) => i % (hs.length > 18 ? 2 : 1) === 0).map((h, i) => {
    const d = ilParts(new Date(h.at)).date;
    const label = i > 0 && d !== lastDate ? DAY_SHORT[new Date(`${d}T12:00:00Z`).getUTCDay()]! : hhmm(h.at).slice(0, 2);
    lastDate = d;
    return { label, prob: r(h.rainProb) };
  });
  return {
    type: "rain", title: X.email.rainHours, text, hours: bars,
    link: siteLink(base, { place: place.place, at: eps[0]?.from ?? new Date(fromMs).toISOString(), layer: "rain", m: kind }, place.coords),
  };
}

function heroFor(cell: Cell, date: string, place: PlaceWx, base: string, kind: AnyMailKind, label: string, compact = false): Section | null {
  const day = cell.daily.find((d) => d.date === date);
  if (!day) return null;
  const awake = hoursOf(cell, date, 7, 22);
  const feels = awake.map((h) => h.feel);
  const feel = feels.length ? { min: r(Math.min(...feels)), max: r(Math.max(...feels)) } : null;
  const showFeel = feel && (Math.abs(feel.min - r(day.min)) >= 2 || Math.abs(feel.max - r(day.max)) >= 2) ? feel : null;
  const vs = cell.yesterday && date === ilParts(new Date(cell.hourly[0]?.at ?? Date.now())).date ? vsYesterday(day, cell.yesterday) : null;
  return {
    type: "hero", place: place.place.name, label, min: r(day.min), max: r(day.max), feel: showFeel,
    sentence: daySentence(cell.hourly, date, vs), code: day.code, compact,
    link: siteLink(base, { place: place.place, at: dayDate(date).toISOString(), m: kind }, place.coords),
  };
}

function eventsSection(events: WxEvent[], places: PlaceWx[], base: string, kind: AnyMailKind): Section | null {
  if (!events.length) return null;
  return {
    type: "events",
    items: events.filter((e) => e.type !== "official-alert").slice(0, 4).map((e) => {
      const p = places.find((x) => x.place.cell === e.cell) ?? places[0]!;
      return {
        what: e.what, when: e.when, where: p.place.name, why: e.why, action: e.action, severity: e.severity,
        link: { label: e.layer === "rain" ? X.email.seeRain : X.email.seeMap, url: siteLink(base, { place: p.place, at: e.start, layer: e.layer, m: kind }, p.coords) },
      };
    }),
  };
}

function wrap(kind: AnyMailKind, input: BuildInput, m: Omit<EmailModel, "kind" | "series" | "greeting" | "dateLine" | "alerts" | "source" | "footer" | "siteUrl">): EmailModel {
  return {
    kind, series: X.series[kind], greeting: X.greeting(kind, input.name, ilParts(input.now).hour), dateLine: dateLine(input.now),
    alerts: alertBlocks(input.alerts, input.now), source: sourceLine(input.run), footer: input.footer, siteUrl: input.siteUrl, ...m,
  };
}

// ─────────────────────────────── יומי ───────────────────────────────

export function buildDaily(input: BuildInput, opt: { tomorrow?: boolean; events?: WxEvent[] } = {}): EmailModel {
  const kind: MailKind = "daily";
  const today = ilParts(input.now).date;
  const date = opt.tomorrow ? addDays(today, 1) : today;
  const dayWord = opt.tomorrow ? X.email.tomorrow : X.email.today;
  const sections: Section[] = [];
  const [main, ...rest] = input.places;
  let subject: string = X.series.daily, preheader = "", tone: Tone = "sunny", title: string = X.series.daily;

  const ev = eventsSection(opt.events ?? [], input.places, input.siteUrl, kind);
  if (main?.cell) {
    const cell = main.cell;
    const day = cell.daily.find((d) => d.date === date);
    const hero = heroFor(cell, date, main, input.siteUrl, kind, dayWord);
    if (day && hero && hero.type === "hero") {
      tone = toneFor(day);
      sections.push(hero);
      if (ev) sections.push(ev);
      // לעומת אתמול / לעומת היום
      if (!opt.tomorrow && cell.yesterday) {
        const vs = vsYesterday(day, cell.yesterday);
        if (Math.abs(vs.diffMax) >= 1.5) sections.push({ type: "compare", text: `${vs.label} (${r(cell.yesterday.max)}° אתמול)`, diff: vs.diffMax });
      } else if (opt.tomorrow) {
        const td = cell.daily.find((d) => d.date === today);
        if (td && Math.abs(day.max - td.max) >= 2) {
          const a = r(Math.abs(day.max - td.max));
          sections.push({ type: "compare", text: `${day.max < td.max ? "קר" : "חם"} ב-${a}° מהיום`, diff: day.max - td.max });
        }
      }
      const cl = clothingFor(hoursOf(cell, date, 7, 21), input.prefs.profile);
      const wear = CLOTHING_LABEL[cl.level];
      const advice: (Section & { type: "advice" })["items"] = [{ key: "wear", title: X.email.wear, text: `${wear} · ${cl.reason}` }];
      const take = takeItems(cl.items);
      if (take) advice.push({ key: "take", title: X.email.take, text: take });
      if (input.prefs.profile.kids) advice.push({ key: "kids", title: "לילדים", text: "שכבה אחת יותר ממה שמתאים לכם, במיוחד בבוקר" });
      sections.push({ type: "advice", items: advice });
      const parts = dayParts(cell.hourly, date);
      if (parts.length >= 2) sections.push({ type: "parts", title: X.email.dayParts, parts: parts.map((p) => ({ label: p.label, t: p.t, feel: p.feel, rainProb: r(p.rainProb), code: p.code, night: p.id === "evening" })) });
      const rs = rainSection(cell, ilToDate(date, 6).getTime(), ilToDate(date, 23).getTime(), main, input.siteUrl, kind, input.now);
      if (rs) sections.push(rs);
      const tip = tipFor(cell, date, input.prefs, main.place.name, input.siteUrl, kind);
      if (tip) sections.push({ ...tip, items: tip.items.map((i) => ({ ...i, title: `${X.email.tip} · ${i.title}` })) });
      subject = X.subject.daily({ place: main.place.name, min: r(day.min), max: r(day.max), short: shortFor(cell, date, wear), tomorrow: !!opt.tomorrow });
      preheader = `${hero.sentence} ${wear}.`;
      title = `${dayWord} ${X.email.forPlace(main.place.name)}`;
    }
  }
  if (!sections.length) sections.push({ type: "text", text: X.email.noData });
  for (const p of rest) {
    if (!p.cell) continue;
    const h = heroFor(p.cell, date, p, input.siteUrl, kind, dayWord, true);
    if (h) sections.push({ type: "divider" }, h);
  }
  sections.push({ type: "button", label: X.email.askAdvisor,
    url: siteLink(input.siteUrl, { place: main?.place, at: dayDate(date).toISOString(), q: `מה ללבוש ${dayWord} ב${main?.place.name ?? ""}?`, m: kind }, main?.coords),
    secondary: { label: X.email.seeMap, url: siteLink(input.siteUrl, { place: main?.place, at: dayDate(date).toISOString(), m: kind }, main?.coords) } });
  return wrap(kind, input, { subject, preheader, title, tone, sections });
}

// ─────────────────────────────── שבועי ───────────────────────────────

function weekRows(cell: Cell, start: string, base: string, place: PlaceWx, kind: AnyMailKind, today: string) {
  return cell.daily.filter((d) => d.date >= start).slice(0, 7).map((d) => {
    const mark: "rain" | "hot" | "good" | undefined = isWet(d) ? "rain" : d.max >= 30 ? "hot" : d.rainProb < 30 && d.max >= 17 && d.max <= 28 && d.windMax < 30 ? "good" : undefined;
    const note = isWet(d) ? `גשם, כ-${r(d.rainSum)} מ"מ` : d.code === "dust" ? "אובך" : d.windMax >= 40 ? "רוח חזקה" : d.max >= 30 ? "חם" : d.max < 14 ? "קר" : d.max < 19 ? "קריר" : "נעים";
    return {
      date: d.date, label: hebDayName(d.date, today), min: r(d.min), max: r(d.max), rainProb: r(d.rainProb), rainSum: Math.round(d.rainSum * 10) / 10,
      code: d.code, note, mark, link: siteLink(base, { place: place.place, at: dayDate(d.date).toISOString(), m: kind }, place.coords),
    };
  });
}

const listDays = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} ו${names[names.length - 1]}`);
const dayName = (date: string, today: string) => { const n = hebDayName(date, today); return n === "היום" || n === "מחר" ? n : `יום ${n}`; };
/** "היום" / "מחר" / "ביום שלישי" – לשילוב במשפט */
const whenDay = (date: string, today: string) => { const n = hebDayName(date, today); return n === "היום" || n === "מחר" ? n : `ביום ${n}`; };

export function weekHeadline(cell: Cell, start: string, today: string): { headline: string; word: string } {
  const days = cell.daily.filter((d) => d.date >= start).slice(0, 7);
  const wet = days.filter(isWet);
  const tr = trends(days);
  const avg = days.reduce((s, d) => s + d.max, 0) / Math.max(1, days.length);
  const word = avg >= 30 ? "חם" : avg < 14 ? "קר" : avg < 19 ? "קריר" : "נעים";
  if (wet.length >= 4) return { headline: "שבוע גשום", word };
  if (wet.length) return { headline: `גשם ${listDays(wet.slice(0, 2).map((d) => whenDay(d.date, today)))}`, word };
  const w = tr.find((t) => t.type === "warming"), c = tr.find((t) => t.type === "cooling");
  if (c) return { headline: `מתקרר לקראת ${dayName(c.date, today)}`, word };
  if (w) return { headline: `מתחמם לקראת ${dayName(w.date, today)}`, word };
  return { headline: `שבוע ${word} ויבש`, word };
}

export function buildWeekly(input: BuildInput, opt: { events?: WxEvent[] } = {}): EmailModel {
  const kind: MailKind = "weekly";
  const today = ilParts(input.now).date;
  const start = ilParts(input.now).hour >= 17 ? addDays(today, 1) : today;
  const [main, ...rest] = input.places;
  const sections: Section[] = [];
  let subject: string = X.series.weekly, preheader = "", tone: Tone = "sunny", title: string = X.email.week;
  if (main?.cell) {
    const cell = main.cell;
    const days = cell.daily.filter((d) => d.date >= start).slice(0, 7);
    const rows = weekRows(cell, start, input.siteUrl, main, kind, today);
    const { headline } = weekHeadline(cell, start, today);
    tone = toneFor(days.find(isWet) ?? days[0] ?? { max: 20, rainProb: 0, rainSum: 0, code: "clear" });
    title = headline;
    const ev = eventsSection(opt.events ?? [], input.places, input.siteUrl, kind);
    if (ev) sections.push(ev);
    sections.push({ type: "days", title: `${X.email.week} ${X.email.forPlace(main.place.name)}`, rows, scale: { min: Math.min(...rows.map((x) => x.min)), max: Math.max(...rows.map((x) => x.max)) } });
    // מה חשוב השבוע
    const hl: (Section & { type: "highlights" })["items"] = [];
    const wet = rows.filter((x) => x.mark === "rain");
    if (wet.length) hl.push({ icon: "rain", text: `גשם ${listDays(wet.map((x) => whenDay(x.date, today)))} – ${wet.length > 1 ? "כדאי מטריה בתיק" : "תכננו מטריה ליום הזה"}` });
    for (const t of trends(days)) {
      if (t.type === "warming") hl.push({ icon: "warm", text: `התחממות לקראת ${dayName(t.date, today)}: מ-${t.from}° ל-${t.to}°` });
      if (t.type === "cooling") hl.push({ icon: "cold", text: `התקררות לקראת ${dayName(t.date, today)}: מ-${t.from}° ל-${t.to}°` });
    }
    const coldest = days.reduce<Day | null>((a, d) => (!a || d.min < a.min ? d : a), null);
    if (coldest && coldest.min < 10) hl.push({ icon: "cold", text: `הלילה הקר ביותר: ${dayName(coldest.date, today)}, ${r(coldest.min)}°` });
    const hottest = days.reduce<Day | null>((a, d) => (!a || d.max > a.max ? d : a), null);
    if (hottest && hottest.max >= 30) hl.push({ icon: "warm", text: `היום החם ביותר: ${dayName(hottest.date, today)}, ${r(hottest.max)}°` });
    const windy = days.find((d) => d.windMax >= 40);
    if (windy) hl.push({ icon: "wind", text: `רוח חזקה ${whenDay(windy.date, today)}, עד ${r(windy.windMax)} קמ"ש` });
    const good = rows.filter((x) => x.mark === "good");
    if (good.length) hl.push({ icon: "good", text: `הכי נעים לצאת: ${listDays(good.slice(0, 3).map((x) => whenDay(x.date, today)))}` });
    if (!hl.length) hl.push({ icon: "info", text: "שבוע יציב, בלי הפתעות מיוחדות" });
    sections.push({ type: "highlights", title: X.email.weekHighlights, items: hl.slice(0, 5) });
    // המלצה מעשית לתחילת השבוע
    const first = days[0];
    if (first) {
      const cl = clothingFor(hoursOf(cell, first.date, 7, 21), input.prefs.profile);
      sections.push({ type: "advice", items: [{ key: "wear", title: `${X.email.wear} ${whenDay(first.date, today)}`, text: `${CLOTHING_LABEL[cl.level]} · ${cl.reason}` }] });
    }
    subject = X.subject.weekly({ place: main.place.name, headline });
    preheader = hl.map((x) => x.text).slice(0, 2).join(" · ");
  } else sections.push({ type: "text", text: X.email.noData });
  for (const p of rest) {
    if (!p.cell) continue;
    const ds = p.cell.daily.filter((d) => d.date >= start).slice(0, 7);
    const wet = ds.filter(isWet);
    sections.push({ type: "divider" }, { type: "text", text: `${p.place.name}: ${r(Math.min(...ds.map((d) => d.min)))}°–${r(Math.max(...ds.map((d) => d.max)))}° במהלך השבוע${wet.length ? `, גשם ${listDays(wet.map((d) => whenDay(d.date, today)))}` : ", יבש"}.` });
  }
  sections.push({ type: "button", label: X.email.askAdvisor,
    url: siteLink(input.siteUrl, { place: main?.place, q: `איך יהיה השבוע ב${main?.place.name ?? ""}?`, m: kind }, main?.coords),
    secondary: { label: X.email.seeMap, url: siteLink(input.siteUrl, { place: main?.place, m: kind }, main?.coords) } });
  return wrap(kind, input, { subject, preheader, title, tone, sections });
}

// ─────────────────────────────── שבת וחג ───────────────────────────────

type Seg = { label: string; from: number; to: number };

/** חלקי החלון: ליל שבת · בוקר · צהריים · אחה"צ · מוצאי שבת (ובחג – לפי הימים) */
export function windowSegments(w: ClosedWindow, label: string): Seg[] {
  const dates = windowDates(w);
  const segs: Seg[] = [];
  const at = (d: string, h: number) => ilToDate(d, h).getTime();
  const first = dates[0]!, last = dates[dates.length - 1]!;
  segs.push({ label: `ליל ${label}`, from: Math.max(Date.parse(w.from), at(first, 16)), to: at(first, 23) });
  const mid = dates.slice(1);
  mid.forEach((d, i) => {
    const multi = mid.length > 1;
    const pre = multi ? `${i === 0 ? "יום א׳" : "יום ב׳"} · ` : "";
    segs.push({ label: `${pre}בוקר`, from: at(d, 7), to: at(d, 11) });
    segs.push({ label: `${pre}צהריים`, from: at(d, 11), to: at(d, 15) });
    if (!multi || d === last) segs.push({ label: `${pre}אחה"צ`, from: at(d, 15), to: at(d, 18) });
  });
  segs.push({ label: label === "שבת" ? "מוצאי שבת" : "צאת החג", from: at(last, 18), to: at(last, 21) });
  return segs.slice(0, 7);
}

export function windowSummary(cell: Cell, w: ClosedWindow): { max: number; min: number; rainProb: number; rainSum: number } | null {
  const hs = hoursBetween(cell, Date.parse(w.from) - 3600_000, Date.parse(w.to));
  if (hs.length < 6) {
    // התחזית השעתית לא מגיעה עד החלון – לפי התחזית היומית לימי החלון
    const ds = cell.daily.filter((d) => windowDates(w).slice(1).includes(d.date));
    if (!ds.length) return null;
    return { max: r(Math.max(...ds.map((d) => d.max))), min: r(Math.min(...ds.map((d) => d.min))), rainProb: r(Math.max(...ds.map((d) => d.rainProb))), rainSum: Math.round(ds.reduce((s, d) => s + d.rainSum, 0) * 10) / 10 };
  }
  return { max: r(Math.max(...hs.map((h) => h.t))), min: r(Math.min(...hs.map((h) => h.t))), rainProb: r(Math.max(...hs.map((h) => h.rainProb))), rainSum: Math.round(hs.reduce((s, h) => s + h.rain, 0) * 10) / 10 };
}

const midCode = (hs: Hour[]) => hs[Math.floor(hs.length / 2)]!.code;

export function buildShabbat(input: BuildInput, w: ClosedWindow, opt: { events?: WxEvent[]; label?: ReturnType<typeof windowLabel> } = {}): EmailModel {
  const wl = opt.label ?? windowLabel(w);
  const kind: MailKind = wl.kind;
  const label = wl.kind === "chag" ? (wl.chag ?? "החג") : "שבת";
  const [main, ...rest] = input.places;
  const sections: Section[] = [];
  let subject = X.series[kind], preheader = "", tone: Tone = "sunny", title = wl.label;
  if (main?.cell) {
    const cell = main.cell;
    const sum = windowSummary(cell, w);
    const segs = windowSegments(w, label === "שבת" ? "שבת" : "החג");
    const parts = segs.map((s) => ({ s, hs: hoursBetween(cell, s.from, s.to) })).filter((x) => x.hs.length > 0).map(({ s, hs }) => ({
      label: s.label, t: r(hs.reduce((a, h) => a + h.t, 0) / hs.length), feel: r(Math.min(...hs.map((h) => h.feel))), rainProb: r(Math.max(...hs.map((h) => h.rainProb))), code: midCode(hs),
      night: ilParts(new Date(s.to)).hour >= 20 || ilParts(new Date(s.to)).hour < 6,
    }));
    if (sum && parts.length) {
      const wet = sum.rainProb >= 50 && sum.rainSum >= 1;
      const word = wet ? "גשומה" : sum.max >= 30 ? "חמה" : sum.max < 14 ? "קרה" : sum.max < 19 ? "קרירה" : "נעימה";
      const chagWord = wet ? "גשום" : sum.max >= 30 ? "חם" : sum.max < 14 ? "קר" : sum.max < 19 ? "קריר" : "נעים";
      tone = toneFor({ max: sum.max, rainProb: sum.rainProb, rainSum: sum.rainSum, code: parts[0]!.code });
      const firstHs = hoursBetween(cell, segs[0]!.from, segs[0]!.to);
      const morningHs = segs[1] ? hoursBetween(cell, segs[1].from, segs[1].to) : [];
      const sentence = [
        parts[0] ? `${parts[0].label}: ${parts[0].t}°${parts[0].rainProb >= 50 ? ", גשם" : ""}.` : "",
        wet ? `גשם צפוי ${parts.filter((p) => p.rainProb >= 50).map((p) => `ב${p.label}`).slice(0, 2).join(" ו")}.` : "בלי גשם.",
        `הכי חם ${r(sum.max)}°, הכי קר ${r(sum.min)}°.`,
      ].filter(Boolean).join(" ");
      sections.push({
        type: "hero", place: main.place.name, label: kind === "chag" ? `${label} ${chagWord}` : `שבת ${word}`, min: sum.min, max: sum.max, feel: null, sentence, code: parts[1]?.code ?? parts[0]!.code,
        link: siteLink(input.siteUrl, { place: main.place, at: new Date(Date.parse(w.from) + 3 * 3600_000).toISOString(), m: kind }, main.coords),
      });
      const ev = eventsSection(opt.events ?? [], input.places, input.siteUrl, kind);
      if (ev) sections.push(ev);
      sections.push({ type: "parts", title: kind === "chag" ? "לאורך החג" : "לאורך השבת", parts });
      const advice: (Section & { type: "advice" })["items"] = [];
      const shul = clothingFor([...firstHs, ...morningHs], input.prefs.profile);
      advice.push({ key: "shul", title: "לבית הכנסת", text: `${CLOTHING_LABEL[shul.level]} · ${shul.reason}` });
      const take = takeItems(shul.items);
      if (take) advice.push({ key: "take", title: X.email.take, text: take });
      const lastDate = windowDates(w).at(-1)!;
      const walk = activityWindows(cell.hourly, "walk", lastDate).find((x) => x.from >= "12:00");
      if (walk) advice.push({ key: "walk", title: "לטיול אחה\"צ", text: `${walk.from}–${walk.to} · ${walk.why}` });
      if (input.prefs.profile.kids) advice.push({ key: "kids", title: "לילדים", text: "שכבה נוספת לליל שבת ולבוקר" });
      sections.push({ type: "advice", items: advice });
      const rs = rainSection(cell, Date.parse(w.from) - 3600_000, Date.parse(w.to), main, input.siteUrl, kind, input.now);
      if (rs) sections.push(rs);
      subject = kind === "chag" ? X.subject.chag({ place: main.place.name, chag: wl.label, min: sum.min, max: sum.max }) : X.subject.shabbat({ place: main.place.name, min: sum.min, max: sum.max, word });
      preheader = `${sentence} ${CLOTHING_LABEL[shul.level]} לבית הכנסת.`;
      title = kind === "chag" ? `${wl.label} ${X.email.forPlace(main.place.name)}` : `שבת ${word} ${X.email.forPlace(main.place.name)}`;
    } else if (sum) {
      // בלי פירוט שעתי: כותרת לפי התחזית היומית + שורת ימים
      const ds = cell.daily.filter((d) => windowDates(w).includes(d.date));
      const wet = sum.rainProb >= 50 && sum.rainSum >= 1;
      const word = wet ? "גשומה" : sum.max >= 30 ? "חמה" : sum.max < 14 ? "קרה" : sum.max < 19 ? "קרירה" : "נעימה";
      tone = toneFor({ max: sum.max, rainProb: sum.rainProb, rainSum: sum.rainSum, code: ds.at(-1)?.code ?? "clear" });
      const sentence = `${wet ? `גשם אפשרי (סיכוי עד ${sum.rainProb}%).` : "בלי גשם."} פירוט לפי שעות יגיע בעדכון הבא.`;
      sections.push({ type: "hero", place: main.place.name, label: kind === "chag" ? label : `שבת ${word}`, min: sum.min, max: sum.max, feel: null, sentence, code: ds.at(-1)?.code ?? "clear",
        link: siteLink(input.siteUrl, { place: main.place, at: w.from, m: kind }, main.coords) });
      const today = ilParts(input.now).date;
      sections.push({ type: "days", title: kind === "chag" ? "ימי החג" : "ימי השבת", rows: weekRows(cell, ds[0]?.date ?? today, input.siteUrl, main, kind, today).filter((x) => ds.some((d) => d.date === x.date)), scale: { min: sum.min, max: sum.max } });
      subject = kind === "chag" ? X.subject.chag({ place: main.place.name, chag: wl.label, min: sum.min, max: sum.max }) : X.subject.shabbat({ place: main.place.name, min: sum.min, max: sum.max, word });
      preheader = sentence;
      title = kind === "chag" ? `${wl.label} ${X.email.forPlace(main.place.name)}` : `שבת ${word} ${X.email.forPlace(main.place.name)}`;
    } else sections.push({ type: "text", text: X.email.noData });
    const times = timesNear(main.coords, new Date(Date.parse(w.from) - 12 * 3600_000));
    if (times) sections.push({ type: "times", title: kind === "chag" ? X.email.chagTimes : X.email.shabbatTimes, place: times.city, in: hhmm(times.in), out: hhmm(times.out), note: X.email.timesNear(times.city) });
  } else sections.push({ type: "text", text: X.email.noData });
  for (const p of rest) {
    if (!p.cell) continue;
    const s = windowSummary(p.cell, w);
    if (s) sections.push({ type: "divider" }, { type: "text", text: `${p.place.name}: ${s.min}°–${s.max}°${s.rainProb >= 50 ? `, גשם (סיכוי ${s.rainProb}%)` : ", בלי גשם"}.` });
  }
  sections.push({ type: "text", text: X.email.shabbatNote, muted: true });
  sections.push({ type: "button", label: X.email.askAdvisor,
    url: siteLink(input.siteUrl, { place: main?.place, at: w.from, q: kind === "chag" ? `איך יהיה בחג ב${main?.place.name ?? ""}?` : `איך יהיה בשבת ב${main?.place.name ?? ""}?`, m: kind }, main?.coords) });
  return wrap(kind, input, { subject, preheader, title, tone, sections });
}

// ─────────────────────────────── שינויים / מיוחד ───────────────────────────────

export function buildEvents(input: BuildInput, events: WxEvent[], kind: "changes" | "special"): EmailModel {
  const main = input.places[0];
  const real = events.filter((e) => e.type !== "official-alert");
  const top = real[0];
  const p = input.places.find((x) => x.place.cell === top?.cell) ?? main;
  const tone: Tone = !top ? "cloudy" : top.layer === "rain" ? "rain" : top.type === "heat" || top.type === "warming" || top.type === "forecast-warmer" ? "hot"
    : top.type === "dust" ? "dust" : top.type === "cold" || top.type === "cooling" || top.type === "forecast-colder" ? "cold" : "cloudy";
  const sections: Section[] = [];
  const ev = eventsSection(real, input.places, input.siteUrl, kind);
  if (ev) sections.push(ev);
  sections.push({ type: "button", label: X.email.askAdvisor,
    url: siteLink(input.siteUrl, { place: p?.place, at: top?.start, q: top ? `${top.what} – מה זה אומר עליי?` : undefined, layer: top?.layer, m: kind }, p?.coords) });
  if (kind === "special") sections.push({ type: "text", text: X.email.officialNote, muted: true });
  const what = top ? (real.length > 1 ? `${top.what} ועוד ${real.length - 1}` : top.what) : (input.alerts[0]?.title ?? X.series[kind]);
  return wrap(kind, input, {
    subject: X.subject[kind]({ what, place: p?.place.name ?? "" }),
    preheader: top ? `${top.when}: ${top.why}. ${top.action}` : "",
    title: top ? `${top.what} ${top.when}` : what, tone, sections,
  });
}

// ─────────────────────────────── מערכתיים ───────────────────────────────

export function kindsSummary(prefs: MailPrefs): string[] {
  const t = prefs.types, out: string[] = [];
  const S = X.site;
  if (t.daily) out.push(`${X.kinds.daily.title} – ${S.dailyHourLabel(prefs.dailyHour)}`);
  if (t.weekly) out.push(`${X.kinds.weekly.title} – ${S.weeklyWhenOpts[prefs.weeklyWhen]}`);
  if (t.shabbat) out.push(`${X.kinds.shabbat.title} – ${S.shabbatWhenOpts[prefs.shabbatWhen]}`);
  if (t.chag) out.push(`${X.kinds.chag.title} – לפני כל חג`);
  if (t.changes) out.push(X.kinds.changes.title);
  if (t.special) out.push(X.kinds.special.title);
  return out;
}

type SysInput = { now: Date; siteUrl: string; name: string | null; places: MailPlace[]; prefs: MailPrefs; url: string; footer: { manage: string; unsub: string } | null };

function sys(kind: "verify" | "welcome" | "manage", i: SysInput, m: Pick<EmailModel, "subject" | "preheader" | "title" | "sections">): EmailModel {
  return {
    kind, series: X.series[kind], greeting: X.greeting(kind, i.name, ilParts(i.now).hour), dateLine: dateLine(i.now), tone: "sunny",
    alerts: [], source: "", footer: i.footer, siteUrl: i.siteUrl, ...m,
  };
}

export function buildVerify(i: SysInput): EmailModel {
  return sys("verify", i, {
    subject: X.subject.verify, preheader: X.email.preheaderVerify, title: X.email.verifyTitle,
    sections: [
      { type: "text", text: X.email.verifyBody },
      { type: "button", label: X.email.verifyCta, url: i.url },
      { type: "highlights", title: X.email.welcomeWhat, items: [
        { icon: "info", text: `מקומות: ${i.places.map((p) => p.name).join(", ")}` },
        ...kindsSummary(i.prefs).map((t) => ({ icon: "good" as const, text: t })),
      ] },
      { type: "text", text: `${X.email.verifyExpires} ${X.email.verifyIgnore}`, muted: true },
    ],
  });
}

export function buildWelcome(i: SysInput): EmailModel {
  return sys("welcome", i, {
    subject: X.subject.welcome, preheader: X.email.welcomeBody, title: X.email.welcomeTitle,
    sections: [
      { type: "text", text: X.email.welcomeBody },
      { type: "highlights", title: X.email.welcomeWhat, items: kindsSummary(i.prefs).map((t) => ({ icon: "good" as const, text: t })) },
      { type: "button", label: X.email.seeMap, url: siteLink(i.siteUrl, { place: i.places[0], m: "welcome" }), secondary: { label: X.email.footerManage, url: i.url } },
      { type: "text", text: X.email.officialNote, muted: true },
    ],
  });
}

export function buildManage(i: SysInput): EmailModel {
  return sys("manage", i, {
    subject: X.subject.manage, preheader: X.email.manageBody, title: X.email.manageTitle,
    sections: [{ type: "text", text: X.email.manageBody }, { type: "button", label: X.email.manageCta, url: i.url }, { type: "text", text: X.email.verifyIgnore.replace("בלי אישור לא יישלח אליכם שום דבר נוסף, והבקשה תימחק תוך יומיים.", "שום דבר לא ישתנה."), muted: true }],
  });
}

