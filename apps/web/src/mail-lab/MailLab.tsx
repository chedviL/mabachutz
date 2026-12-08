/**
 * מעבדת המיילים (12א.12) – מקומית, מבודדת, לא ציבורית.
 * כל המיילים נבנים ומרונדרים כאן בדפדפן מאותו קוד שהשרת שולח (packages/mail), מעולמות הבדיקה (data/worlds).
 * שינוי ב-packages/mail/src/texts.ts מתעדכן כאן מיד (Vite).
 */
import type { Cell, Meta, Place } from "@mabachutz/core/contracts";
import { windowsAround } from "@mabachutz/mail/calendar";
import { estimate, fits } from "@mabachutz/mail/capacity";
import { DEFAULT_PREFS, type MailPrefs } from "@mabachutz/mail/contracts";
import { render } from "@mabachutz/mail/render";
import { eventsFor, inputFor, sampleSet, type WorldBundle } from "@mabachutz/mail/samples";
import { upcomingJobs } from "@mabachutz/mail/schedule";
import { MAIL_TEXTS } from "@mabachutz/mail/texts";
import { useEffect, useMemo, useState } from "react";
import { InviteCard } from "../features/mail/MailFeature";
import { KindsField, MoreOptions } from "../features/mail/PrefsFields";
import { SubscribeForm } from "../features/mail/SubscribeForm";
import "../features/mail/mail.css";

type WorldDef = { id: string; label: string; clock: string; description?: string };
const json = async <T,>(u: string): Promise<T> => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json() as Promise<T>; };
const KEY_PLACES = ["jerusalem", "tel-aviv", "bnei-brak", "haifa", "beit-shemesh", "modiin-illit", "beer-sheva", "safed", "eilat", "elad"];

/** טעינת עולם לדפדפן: meta, places, ותאי המקומות הנבחרים (נוכחי + קודם) */
async function loadBundle(def: WorldDef, placeIds: string[]): Promise<WorldBundle> {
  const base = def.id === "real" ? "/data/v1" : `/lab-data/${def.id}/v1`;
  const [meta, places] = await Promise.all([json<Meta>(`${base}/meta.json`), json<Place[]>(`${base}/places.json`)]);
  const cells = new Map<string, Cell | null>(), prev = new Map<string, Cell | null>();
  const ids = placeIds.map((id) => places.find((p) => p.id === id)?.cell).filter((c): c is string => !!c);
  await Promise.all(ids.flatMap((c) => [
    json<Cell>(`${base}/cells/${c}.json`).then((x) => cells.set(c, x)).catch(() => cells.set(c, null)),
    json<Cell>(`${base}/prev-cells/${c}.json`).then((x) => prev.set(c, x)).catch(() => prev.set(c, null)),
  ]));
  return { id: def.id, label: def.label, now: def.id === "real" ? new Date() : new Date(def.clock), meta, places, cell: (id) => cells.get(id) ?? null, prev: (id) => prev.get(id) ?? null };
}

const box: React.CSSProperties = { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 16, padding: 14 };
const h3: React.CSSProperties = { margin: "0 0 10px", fontSize: 15, fontWeight: 600 };

export function MailLab() {
  const [worlds, setWorlds] = useState<WorldDef[]>([]);
  const [worldId, setWorldId] = useState("thursday-shabbat");
  const [placeIds, setPlaceIds] = useState<string[]>(["jerusalem"]);
  const [name, setName] = useState("רות");
  const [alert, setAlert] = useState(false);
  const [prefs, setPrefs] = useState<MailPrefs>({ ...DEFAULT_PREFS, types: { ...DEFAULT_PREFS.types, daily: true } });
  const [bundle, setBundle] = useState<WorldBundle | null>(null);
  const [sampleId, setSampleId] = useState("shabbat");
  const [view, setView] = useState<"both" | "desktop" | "mobile">("both");
  const [mode, setMode] = useState<"render" | "text" | "source">("render");
  const [dark, setDark] = useState(false);
  const [basic, setBasic] = useState(false);
  const [edit, setEdit] = useState<{ subject?: string; preheader?: string; title?: string }>({});
  const [tab, setTab] = useState<"mail" | "site" | "ops">("mail");

  useEffect(() => { void json<WorldDef[]>("/lab-data/index.json").then((w) => setWorlds([...w, { id: "real", label: "נתונים אמיתיים (data/out)", clock: "" }])).catch(() => setWorlds([])); }, []);
  const def = worlds.find((w) => w.id === worldId);
  useEffect(() => { if (def) void loadBundle(def, placeIds).then(setBundle).catch(() => setBundle(null)); }, [def, placeIds]);

  const samples = useMemo(() => (bundle ? sampleSet(bundle, { placeIds, name: name.trim() || null, demoAlert: alert, prefs }) : []), [bundle, placeIds, name, alert, prefs]);
  const sample = samples.find((s) => s.id === sampleId) ?? samples[0];
  useEffect(() => setEdit({}), [sampleId, worldId]);
  const out = useMemo(() => (sample ? render({ ...sample.model, ...Object.fromEntries(Object.entries(edit).filter(([, v]) => v !== undefined && v !== "")) }) : null), [sample, edit]);
  const html = useMemo(() => {
    if (!out) return "";
    let h = out.html;
    if (dark) h = h.replace("@media (prefers-color-scheme:dark)", "@media all");
    if (basic) h = h.replace(/<style[\s\S]*?<\/style>/g, "");
    return h;
  }, [out, dark, basic]);

  const placeOpts = useMemo(() => {
    const all = bundle?.places ?? [];
    const key = KEY_PLACES.map((id) => all.find((p) => p.id === id)).filter((p): p is Place => !!p);
    return [...key, ...all.filter((p) => !KEY_PLACES.includes(p.id) && p.kind !== "neighborhood").sort((a, b) => a.name.localeCompare(b.name, "he"))];
  }, [bundle]);

  return (
    <div style={{ minHeight: "100dvh", background: "var(--bg, #f3f4f5)", color: "var(--ink)", padding: 16, fontSize: 15 }}>
      <header style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>מעבדת המיילים</h1>
        <span className="l-badge">פיתוח בלבד · לא נשלח לאף אחד</span>
        <div style={{ flex: 1 }} />
        {(["mail", "site", "ops"] as const).map((t) => (
          <button key={t} type="button" className="m-pill" aria-pressed={tab === t} onClick={() => setTab(t)}>{{ mail: "המיילים", site: "החלון והטופס באתר", ops: "תזמון, אירועים ומכסות" }[t]}</button>
        ))}
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 300px) 1fr", gap: 16, alignItems: "start" }}>
        {/* בקרות */}
        <aside style={{ display: "grid", gap: 12, position: "sticky", top: 16 }}>
          <div style={box}>
            <h3 style={h3}>עולם ומקום</h3>
            <label className="m-lbl" htmlFor="w">עולם (עונה / תרחיש)</label>
            <select id="w" className="m-select" style={{ width: "100%" }} value={worldId} onChange={(e) => setWorldId(e.target.value)}>
              {worlds.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
            </select>
            {def?.description && <p className="m-note" style={{ margin: "6px 0 0" }}>{def.description}</p>}
            {bundle && <p className="m-note" style={{ margin: "4px 0 0" }} dir="ltr">{bundle.now.toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" })}</p>}
            <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
              {[0, 1, 2].map((i) => (
                <select key={i} className="m-select" value={placeIds[i] ?? ""} aria-label={`מקום ${i + 1}`}
                  onChange={(e) => { const v = [...placeIds]; if (e.target.value) v[i] = e.target.value; else v.splice(i, 1); setPlaceIds(v.filter(Boolean)); }}>
                  <option value="">{i === 0 ? "בחרו מקום" : "— בלי מקום נוסף —"}</option>
                  {placeOpts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              ))}
            </div>
            <label className="m-lbl" htmlFor="nm" style={{ marginTop: 10 }}>שם לפנייה</label>
            <input id="nm" className="m-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="(בלי שם)" />
            <label className="m-consent" style={{ marginTop: 10 }}><input type="checkbox" checked={alert} onChange={(e) => setAlert(e.target.checked)} /><span>אזהרה רשמית לדוגמה</span></label>
          </div>
          <div style={box}>
            <h3 style={h3}>העדפות המנוי</h3>
            <MoreOptions prefs={prefs} onChange={setPrefs} />
          </div>
        </aside>

        <main style={{ minWidth: 0 }}>
          {tab === "mail" && (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                {samples.map((s) => <button key={s.id} type="button" className="m-pill" aria-pressed={sample?.id === s.id} onClick={() => setSampleId(s.id)}>{s.label}</button>)}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 10 }}>
                {(["both", "desktop", "mobile"] as const).map((v) => <button key={v} type="button" className="m-pill" aria-pressed={view === v} onClick={() => setView(v)}>{{ both: "מחשב + טלפון", desktop: "מחשב", mobile: "טלפון" }[v]}</button>)}
                <span style={{ width: 10 }} />
                {(["render", "text", "source"] as const).map((v) => <button key={v} type="button" className="m-pill" aria-pressed={mode === v} onClick={() => setMode(v)}>{{ render: "תצוגה", text: "טקסט פשוט", source: "HTML" }[v]}</button>)}
                <span style={{ width: 10 }} />
                <label className="m-consent" style={{ fontSize: 14 }}><input type="checkbox" checked={dark} onChange={(e) => setDark(e.target.checked)} />מצב כהה</label>
                <label className="m-consent" style={{ fontSize: 14 }}><input type="checkbox" checked={basic} onChange={(e) => setBasic(e.target.checked)} />תוכנת דואר בסיסית (בלי CSS)</label>
              </div>
              {out && sample && (
                <>
                  <Inbox subject={out.subject} preheader={sample.model.preheader} />
                  <div style={{ ...box, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, margin: "10px 0" }}>
                    <EditField label="כותרת (נושא)" value={edit.subject} ph={sample.model.subject} onChange={(v) => setEdit({ ...edit, subject: v })} />
                    <EditField label="שורת תצוגה מקדימה" value={edit.preheader} ph={sample.model.preheader} onChange={(v) => setEdit({ ...edit, preheader: v })} />
                    <EditField label="כותרת ראשית" value={edit.title} ph={sample.model.title} onChange={(v) => setEdit({ ...edit, title: v })} />
                    <p className="m-note" style={{ gridColumn: "1 / -1", margin: 0 }}>עריכה כאן זמנית לניסוי. לשינוי קבוע – packages/mail/src/texts.ts (מתעדכן כאן מיד).</p>
                  </div>
                  {mode === "render" && (
                    <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
                      {view !== "mobile" && <Frame html={html} width={720} label="מחשב · 720" />}
                      {view !== "desktop" && <Frame html={html} width={390} label="טלפון · 390" />}
                    </div>
                  )}
                  {mode === "text" && <pre style={{ ...box, whiteSpace: "pre-wrap", direction: "rtl", fontFamily: "inherit", lineHeight: 1.6 }}>{out.text}</pre>}
                  {mode === "source" && <pre style={{ ...box, whiteSpace: "pre-wrap", direction: "ltr", textAlign: "left", fontSize: 12, maxHeight: "75vh", overflow: "auto" }}>{html}</pre>}
                  <p className="m-note">גודל ה-HTML: {(new Blob([out.html]).size / 1024).toFixed(1)}KB (Gmail חותך מעל 102KB) · בלי תמונות, בלי סקריפטים, בלי פיקסל מעקב</p>
                  <TestSend subject={out.subject} html={out.html} text={out.text} />
                </>
              )}
              {!samples.length && <p>טוען…</p>}
            </>
          )}

          {tab === "site" && (
            <div style={{ display: "grid", gap: 16 }}>
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
                <MockScreen w={760} h={560} label="חלון ההזמנה – מחשב">
                  <InviteCard narrow={false} place={bundle?.places.find((p) => p.id === placeIds[0])?.name ?? null} showNever={false} onYes={() => setTab("site")} onAction={() => {}} />
                </MockScreen>
                <MockScreen w={390} h={720} label="חלון ההזמנה – טלפון (הצגה חוזרת)">
                  <InviteCard narrow place={bundle?.places.find((p) => p.id === placeIds[0])?.name ?? null} showNever onYes={() => {}} onAction={() => {}} />
                </MockScreen>
              </div>
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
                <div className="m-card" style={{ width: 540, padding: "26px 28px" }}>
                  <div className="m-eyebrow">טופס ההצטרפות (שולח לשרת המקומי: SQLite + תיבת יציאה, לא נשלח מייל)</div>
                  <h2 className="m-title">{MAIL_TEXTS.site.formTitle}</h2>
                  <SubscribeForm onDone={() => {}} onSubscribed={() => {}} />
                </div>
                <div style={{ ...box, width: 360 }}>
                  <h3 style={h3}>בחירת סוגים (כמו בטופס)</h3>
                  <KindsField prefs={prefs} onChange={setPrefs} />
                </div>
              </div>
              <p className="m-note">דף הקישורים מהמיילים: <a href="/mail.html#manage=demo">/mail.html#manage=…</a> · <a href="/mail.html">בקשת קישור</a> · <a href="/mail.html#admin">ניהול</a></p>
            </div>
          )}

          {tab === "ops" && bundle && <Ops bundle={bundle} prefs={prefs} placeIds={placeIds} alert={alert} />}
        </main>
      </div>
    </div>
  );
}

function EditField({ label, value, ph, onChange }: { label: string; value: string | undefined; ph: string; onChange: (v: string) => void }) {
  return <label style={{ display: "block" }}><span className="m-lbl">{label}</span><input className="m-input" style={{ minHeight: 40, fontSize: 14 }} value={value ?? ""} placeholder={ph} onChange={(e) => onChange(e.target.value)} /></label>;
}

/** איך זה נראה ברשימת המיילים */
function Inbox({ subject, preheader }: { subject: string; preheader: string }) {
  return (
    <div style={{ ...box, display: "flex", gap: 12, alignItems: "center" }}>
      <span style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--accent-soft)", display: "grid", placeItems: "center", color: "var(--accent)", fontWeight: 700 }}>מ</span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: "flex", gap: 8 }}><b>{MAIL_TEXTS.senderName}</b><span className="m-note">· תיבת הדואר</span></div>
        <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}><b>{subject}</b> <span style={{ color: "var(--ink-soft)" }}>– {preheader}</span></div>
      </div>
    </div>
  );
}

function Frame({ html, width, label }: { html: string; width: number; label: string }) {
  const [h, setH] = useState(900);
  return (
    <figure style={{ margin: 0 }}>
      <figcaption className="m-note" style={{ marginBottom: 4 }}>{label}</figcaption>
      <iframe title={label} srcDoc={html} sandbox="allow-same-origin allow-popups" style={{ width, height: h, border: "1px solid var(--line)", borderRadius: 12, background: "#fff" }}
        onLoad={(e) => { const d = e.currentTarget.contentDocument; if (d) setH(Math.min(4000, d.documentElement.scrollHeight + 4)); }} />
    </figure>
  );
}

function MockScreen({ w, h, label, children }: { w: number; h: number; label: string; children: React.ReactNode }) {
  return (
    <figure style={{ margin: 0 }}>
      <figcaption className="m-note" style={{ marginBottom: 4 }}>{label}</figcaption>
      <div className="l-stage" style={{ position: "relative", width: w, height: h, overflow: "hidden", borderRadius: 18, border: "1px solid var(--line)", background: "linear-gradient(160deg, var(--map-land, #e9ece6), var(--map-sea, #cfe0ea))" }}>
        {children}
      </div>
    </figure>
  );
}

/** שליחת בדיקה – רק לכתובות שב-MAIL_TEST_TO (שרת מקומי). בלי ספק אמיתי – נכתב לתיבת היציאה בלבד */
function TestSend({ subject, html, text }: { subject: string; html: string; text: string }) {
  const [st, setSt] = useState<{ provider: string; testTo: string[]; budget: unknown } | null>(null);
  const [to, setTo] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { void fetch("/api/mail/lab/status").then((r) => (r.ok ? r.json() : null)).then(setSt).catch(() => setSt(null)); }, []);
  if (!st) return <p className="m-note">שליחת בדיקה: השרת המקומי לא פעיל (npm run dev:api).</p>;
  return (
    <div style={{ ...box, marginTop: 10 }}>
      <h3 style={h3}>שליחת בדיקה</h3>
      <p className="m-note" style={{ marginTop: 0 }}>ספק: <b>{st.provider}</b>{st.provider === "outbox" ? " – לא נשלח באמת; נכתב ל-data/mail/outbox" : ""} · כתובות מאושרות (MAIL_TEST_TO): {st.testTo.length ? st.testTo.join(", ") : "לא הוגדרו"}</p>
      <div style={{ display: "flex", gap: 8 }}>
        <input className="m-input" dir="ltr" style={{ maxWidth: 320 }} placeholder="כתובת מהרשימה המאושרת" value={to} onChange={(e) => setTo(e.target.value)} />
        <button type="button" className="m-btn" disabled={!st.testTo.length || !to} onClick={async () => {
          const r = await fetch("/api/mail/lab/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to, subject, html, text }) });
          const j = await r.json().catch(() => ({}));
          setMsg(r.ok ? `נשלח (${j.id ?? "outbox"})` : `לא נשלח: ${j.error ?? r.status}`);
        }}>שליחה</button>
      </div>
      {msg && <p className="m-note" role="status">{msg}</p>}
    </div>
  );
}

function Ops({ bundle, prefs, placeIds, alert }: { bundle: WorldBundle; prefs: MailPrefs; placeIds: string[]; alert: boolean }) {
  const [subs, setSubs] = useState(50);
  const input = useMemo(() => inputFor(bundle, { placeIds, prefs, demoAlert: alert }), [bundle, placeIds, prefs, alert]);
  const events = useMemo(() => eventsFor(bundle, input), [bundle, input]);
  const jobs = useMemo(() => upcomingJobs({ ...prefs, types: { ...prefs.types } }, bundle.now, windowsAround(bundle.now, 14), 24 * 10), [prefs, bundle]);
  const est = estimate(subs);
  const fmt = (d: Date) => d.toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", weekday: "long", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
      <section style={box}>
        <h3 style={h3}>מתי יישלח – 10 הימים הבאים (לפי ההעדפות, שבת וחג מדולגים)</h3>
        <ul style={{ margin: 0, paddingInlineStart: 18, lineHeight: 1.8 }}>
          {jobs.map((j) => <li key={`${j.kind}${j.key}`}><b>{MAIL_TEXTS.series[j.kind]}</b> · {fmt(j.slot)}{j.tomorrow ? " (למחר)" : ""}{j.label ? ` · ${j.label.label}` : ""} <span className="m-note">עד {fmt(j.expires)}</span></li>)}
          {!jobs.length && <li>אין</li>}
        </ul>
      </section>
      <section style={box}>
        <h3 style={h3}>אירועים שמנוע השינויים מזהה ({events.length})</h3>
        <ul style={{ margin: 0, paddingInlineStart: 18, lineHeight: 1.6 }}>
          {events.map((e) => <li key={e.id} style={{ marginBottom: 6 }}><b>{e.what}</b> <span className="m-note">[{e.family} · חומרה {e.severity} · {e.id}]</span><br />{e.when} – {e.why}</li>)}
          {!events.length && <li>אין שינוי משמעותי – לא יישלח מייל שינוי.</li>}
        </ul>
      </section>
      <section style={box}>
        <h3 style={h3}>מחשבון מכסות</h3>
        <label className="m-optrow"><span>מנויים</span><input className="m-input" style={{ width: 120 }} type="number" min={1} value={subs} onChange={(e) => setSubs(Math.max(1, Number(e.target.value) || 1))} /></label>
        <p style={{ margin: "10px 0" }}>שבוע: <b className="l-num">{est.week}</b> · חודש: <b className="l-num">{est.month}</b> · היום העמוס (חמישי): <b className="l-num">{est.peakDay}</b></p>
        <ul style={{ margin: 0, paddingInlineStart: 18 }}>
          {(["resend", "brevo"] as const).map((p) => { const f = fits(p); const ok = subs <= f.maxSubscribers; return <li key={p}>{p}: עד <b>{f.maxSubscribers}</b> מנויים במסלול החינמי {ok ? "✓" : "✗ חריגה – צריך פתרון לפני שמגיעים לכאן"}</li>; })}
        </ul>
        <p className="m-note">מקדם ביטחון 95% ושמירת 10% מהמכסה היומית לאימותים ואזהרות. השליחה נעצרת לפני המכסה – לעולם לא חיוב.</p>
      </section>
    </div>
  );
}
