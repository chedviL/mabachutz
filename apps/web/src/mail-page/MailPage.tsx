/**
 * דף אחד לכל קישורי המייל (12א.9). האסימון ב-hash – לא נשלח לשרת בבקשת הדף ולא נרשם ביומנים;
 * הוא נשלח רק בגוף POST. בשבת ובחג – מסך סגור.
 */
import { isClosed } from "@mabachutz/core/time";
import type { Meta, Place } from "@mabachutz/core/contracts";
import type { MailPlace, MailPrefs } from "@mabachutz/mail/contracts";
import type { AdminSub, PublicSub } from "@mabachutz/mail";
import { MAIL_TEXTS } from "@mabachutz/mail/texts";
import { useEffect, useState } from "react";
import { Closed } from "../app/Closed";
import { mailBase, mailPost } from "../features/mail/api";
import { EMAIL_RE, KindsField, MoreOptions, PlacesField, anyKind } from "../features/mail/PrefsFields";
import "../features/mail/mail.css";
import { useData } from "../lib/data";
import { dataBase } from "../lib/lab-flags";
import { Wordmark } from "../ui/parts";

const T = MAIL_TEXTS.site;
type View = { kind: "confirm" | "manage" | "unsub"; token: string } | { kind: "request" } | { kind: "admin" };

function readView(): View {
  const h = new URLSearchParams(location.hash.slice(1));
  for (const k of ["confirm", "manage", "unsub"] as const) { const t = h.get(k); if (t) return { kind: k, token: t }; }
  return h.has("admin") ? { kind: "admin" } : { kind: "request" };
}

async function loadBasics(): Promise<Meta | null> {
  const j = async <X,>(p: string, base = dataBase()) => { const r = await fetch(base + p); if (!r.ok) throw new Error(p); return r.json() as Promise<X>; };
  j<Place[]>("places.json").then((places) => useData.setState({ places })).catch(() => {});
  const [, meta] = await Promise.all([
    j<{ apiBase?: string | null }>(`config.json?_=${Date.now()}`, import.meta.env.BASE_URL).then((config) => useData.setState({ config })).catch(() => {}),
    j<Meta>(`meta.json?_=${Date.now()}`).catch(() => null),
  ]);
  return meta;
}

export function MailPage() {
  const [view, setView] = useState<View>(readView);
  const [meta, setMeta] = useState<Meta | null | undefined>(undefined);
  useEffect(() => { void loadBasics().then(setMeta); }, []);
  useEffect(() => { const f = () => setView(readView()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const closed = meta ? isClosed(new Date(), meta.closed) : null;
  if (closed) return <Closed kind={closed.kind} />;
  const siteHref = import.meta.env.BASE_URL;
  // מחכים לתצורה (כתובת השרת) ולמידע על שבת לפני הפעולה הראשונה
  const ready = meta !== undefined;
  return (
    <main className="l-stage" style={{ minHeight: "100dvh", overflowY: "auto", padding: "max(20px, env(safe-area-inset-top)) 14px 40px" }}>
      <div style={{ maxWidth: 580, margin: "0 auto" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "4px 4px 18px" }}>
          <a href={siteHref} style={{ color: "inherit", textDecoration: "none" }} aria-label={T.backToSite}><Wordmark size={22} /></a>
          <a className="m-link" href={siteHref}>{T.backToSite}</a>
        </header>
        <section className="m-card" style={{ padding: "26px clamp(18px, 4vw, 30px) 24px" }}>
          {!ready ? <p className="m-body">{T.loading}</p> : !mailBase() ? <p className="m-body">{T.unavailable}</p> :
            view.kind === "confirm" ? <Confirm token={view.token} /> :
            view.kind === "manage" ? <Manage token={view.token} /> :
            view.kind === "unsub" ? <Unsub token={view.token} /> :
            view.kind === "admin" ? <Admin /> : <RequestLink />}
        </section>
      </div>
    </main>
  );
}

const errText = (e: string) => (e === "token" ? T.invalidLink : e === "closed" ? T.errClosed : e === "rate" ? T.errRate : T.errServer);

function Confirm({ token }: { token: string }) {
  const [state, setState] = useState<{ sub: PublicSub; manage: string } | { error: string } | null>(null);
  useEffect(() => {
    let live = true;
    void mailPost<{ sub: PublicSub; manage: string }>("/confirm", { token }).then((r) => {
      if (!live) return;
      if (r.ok) { setState({ sub: r.sub, manage: r.manage }); history.replaceState(null, "", `#manage=${r.manage}`); } else setState({ error: r.error });
    });
    return () => { live = false; };
  }, [token]);
  if (!state) return <p className="m-body">{T.confirming}</p>;
  if ("error" in state) return <Problem text={errText(state.error)} />;
  return (
    <>
      <div className="m-done" style={{ textAlign: "start", padding: 0 }}>
        <div className="ic" style={{ margin: "0 0 12px" }} aria-hidden>✓</div>
        <h1 className="m-title">{T.confirmedTitle}</h1>
        <p className="m-body">{T.confirmedBody}</p>
      </div>
      <hr className="l-sep" style={{ margin: "20px 0" }} />
      <Editor token={state.manage} sub={state.sub} />
    </>
  );
}

function Manage({ token }: { token: string }) {
  const [state, setState] = useState<PublicSub | { error: string } | null>(null);
  useEffect(() => {
    let live = true;
    void mailPost<{ sub: PublicSub }>("/prefs/get", { token }).then((r) => live && setState(r.ok ? r.sub : { error: r.error }));
    return () => { live = false; };
  }, [token]);
  if (!state) return <p className="m-body">{T.loading}</p>;
  if ("error" in state) return <><Problem text={errText(state.error)} />{state.error === "token" && <div style={{ marginTop: 18 }}><RequestLink compact /></div>}</>;
  return (
    <>
      <h1 className="m-title">{T.pageTitle}</h1>
      <p className="m-body" style={{ marginBottom: 18 }}>{T.manageIntro}</p>
      <Editor token={token} sub={state} />
    </>
  );
}

function Editor({ token, sub }: { token: string; sub: PublicSub }) {
  const places = useData((s) => s.places);
  const [name, setName] = useState(sub.name ?? "");
  const [chosen, setChosen] = useState<MailPlace[]>(sub.places);
  const [prefs, setPrefs] = useState<MailPrefs>(sub.prefs);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const [asking, setAsking] = useState(false);
  const dirty = () => setMsg(null);

  const save = async () => {
    if (!chosen.length) return setMsg({ ok: false, text: T.errPlace });
    if (!anyKind(prefs)) return setMsg({ ok: false, text: T.errKinds });
    setBusy(true);
    const r = await mailPost("/prefs", { token, name: name.trim().slice(0, 30), places: chosen, prefs });
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: T.saved } : { ok: false, text: errText(r.error) });
  };
  const unsub = async () => {
    setBusy(true);
    const r = await mailPost("/unsubscribe", { token });
    setBusy(false);
    if (r.ok) { setGone(true); history.replaceState(null, "", location.pathname); } else setMsg({ ok: false, text: errText(r.error) });
  };
  if (gone) return <Unsubscribed />;

  return (
    <div className="m-form">
      <p className="m-note" style={{ margin: 0 }}>{T.sentTo("")}<bdi dir="ltr">{sub.email}</bdi></p>
      <div>
        <label className="m-lbl" htmlFor="m-name">{T.name}</label>
        <input id="m-name" className="m-input" maxLength={30} placeholder={T.namePh} value={name} onChange={(e) => { setName(e.target.value); dirty(); }} />
      </div>
      <PlacesField value={chosen} onChange={(v) => { setChosen(v); dirty(); }} places={places} />
      <KindsField prefs={prefs} onChange={(p) => { setPrefs(p); dirty(); }} />
      <MoreOptions prefs={prefs} onChange={(p) => { setPrefs(p); dirty(); }} />
      <div className="m-actions" style={{ marginTop: 0 }}>
        <button type="button" className="m-btn" disabled={busy} onClick={() => void save()}>{T.save}</button>
        {msg && <span role="status" className={msg.ok ? "m-note" : "m-err"} style={{ margin: 0, fontSize: 14.5 }}>{msg.ok ? `✓ ${msg.text}` : msg.text}</span>}
      </div>
      <hr className="l-sep" style={{ margin: "6px 0" }} />
      {!asking ? (
        <div><span className="m-note">{T.unsubFromManage} </span><button type="button" className="m-link" onClick={() => setAsking(true)}>{T.unsubscribe}</button></div>
      ) : (
        <div role="alertdialog" aria-label={T.unsubTitle}>
          <p className="m-body" style={{ color: "var(--ink)" }}>{T.unsubConfirm}</p>
          <div className="m-actions">
            <button type="button" className="m-btn" style={{ background: "var(--warn-red)" }} disabled={busy} onClick={() => void unsub()}>{T.unsubDo}</button>
            <button type="button" className="m-btn ghost" onClick={() => setAsking(false)}>{T.keep}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** קישור הביטול מהמייל: עוד לחיצה אחת (סורקי קישורים לא מבטלים בטעות) */
function Unsub({ token }: { token: string }) {
  const [state, setState] = useState<"ask" | "busy" | "done" | { error: string }>("ask");
  if (state === "done") return <Unsubscribed />;
  if (typeof state === "object") return <Problem text={state.error === "token" ? T.invalidLink : errText(state.error)} />;
  return (
    <>
      <h1 className="m-title">{T.unsubTitle}</h1>
      <p className="m-body">{T.unsubBody}</p>
      <div className="m-actions">
        <button type="button" className="m-btn" disabled={state === "busy"} onClick={async () => {
          setState("busy");
          const r = await mailPost("/unsubscribe", { token });
          if (r.ok) { history.replaceState(null, "", location.pathname); setState("done"); } else setState({ error: r.error });
        }}>{T.unsubDo}</button>
        <a className="m-btn ghost" href={import.meta.env.BASE_URL} style={{ textDecoration: "none" }}>{T.keep}</a>
      </div>
    </>
  );
}

function Unsubscribed() {
  return (
    <div role="status">
      <h1 className="m-title">{T.unsubscribedTitle}</h1>
      <p className="m-body">{T.unsubscribedBody}</p>
      <div className="m-actions"><a className="m-btn ghost" href={import.meta.env.BASE_URL} style={{ textDecoration: "none" }}>{T.backToSite}</a></div>
    </div>
  );
}

function RequestLink({ compact }: { compact?: boolean }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | { error: string }>("idle");
  if (state === "sent") return <p className="m-body" role="status">✓ {T.requestSent}</p>;
  return (
    <form className="m-form" noValidate onSubmit={async (e) => {
      e.preventDefault();
      const em = email.trim().toLowerCase();
      if (!EMAIL_RE.test(em)) return setState({ error: "email" });
      setState("busy");
      const r = await mailPost("/manage-link", { email: em });
      setState(r.ok ? "sent" : { error: r.error });
    }}>
      {!compact && <><h1 className="m-title" style={{ margin: 0 }}>{T.requestTitle}</h1><p className="m-body" style={{ margin: 0 }}>{T.requestBody}</p></>}
      <div>
        <label className="m-lbl" htmlFor="m-req">{T.email}</label>
        <input id="m-req" className="m-input" type="email" dir="ltr" inputMode="email" autoComplete="email" placeholder={T.emailPh} value={email}
          onChange={(e) => { setEmail(e.target.value); if (typeof state === "object") setState("idle"); }} aria-invalid={typeof state === "object"} />
        {typeof state === "object" && <div className="m-err" role="alert">{state.error === "email" ? T.errEmail : errText(state.error)}</div>}
      </div>
      <div className="m-actions" style={{ marginTop: 0 }}><button type="submit" className="m-btn" disabled={state === "busy"}>{T.requestManage}</button></div>
    </form>
  );
}

function Problem({ text }: { text: string }) {
  return <div role="alert"><h1 className="m-title">{T.pageTitle}</h1><p className="m-body">{text}</p></div>;
}

/** בעלת האתר: רשימה, חיפוש ומחיקה. בייצור – מאחורי Cloudflare Access; בפיתוח – אסימון. אין שליחה לכולם. */
function Admin() {
  const [tok, setTok] = useState(() => sessionStorage.getItem("mb.mailAdmin") ?? "");
  const [q, setQ] = useState("");
  const [data, setData] = useState<{ counts: { active: number; pending: number }; subs: AdminSub[]; usage: { day: string; key: string; n: number }[] } | null>(null);
  const [err, setErr] = useState(false);
  const load = async (query = q) => {
    const r = await fetch(`${mailBase()}/admin?q=${encodeURIComponent(query)}`, { headers: tok ? { authorization: `Bearer ${tok}` } : {} }).catch(() => null);
    if (!r?.ok) { setErr(true); setData(null); return; }
    setErr(false); setData(await r.json());
    if (tok) sessionStorage.setItem("mb.mailAdmin", tok);
  };
  useEffect(() => { void load(""); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const del = async (s: AdminSub) => {
    if (!confirm(T.adminDeleteAsk(s.email))) return;
    await fetch(`${mailBase()}/admin/${encodeURIComponent(s.id)}`, { method: "DELETE", headers: tok ? { authorization: `Bearer ${tok}` } : {} });
    void load();
  };
  if (!data) {
    return (
      <form className="m-form" onSubmit={(e) => { e.preventDefault(); void load(); }}>
        <h1 className="m-title" style={{ margin: 0 }}>{T.admin}</h1>
        <input className="m-input" type="password" dir="ltr" autoComplete="off" placeholder={T.adminTokenPh} value={tok} onChange={(e) => setTok(e.target.value)} aria-invalid={err} />
        <div><button type="submit" className="m-btn">{T.adminLogin}</button></div>
      </form>
    );
  }
  return (
    <div className="m-form">
      <h1 className="m-title" style={{ margin: 0 }}>{T.admin}</h1>
      <p className="m-body" style={{ margin: 0 }}>{T.adminCounts(data.counts.active, data.counts.pending)}</p>
      <p className="m-note" style={{ margin: 0 }}>{T.adminNoBroadcast}</p>
      <form onSubmit={(e) => { e.preventDefault(); void load(); }}>
        <input className="m-input" dir="ltr" placeholder={T.adminSearch} aria-label={T.adminSearch} value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      {data.subs.length === 0 ? <p className="m-body">{T.adminEmpty}</p> : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {data.subs.map((s) => (
            <li key={s.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 0", borderTop: "1px solid var(--line)" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div dir="ltr" style={{ textAlign: "right", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>{s.email}</div>
                <div className="m-note">{s.status} · {s.places.join(", ")} · {s.kinds.map((k) => MAIL_TEXTS.kinds[k as keyof typeof MAIL_TEXTS.kinds]?.title ?? k).join(", ")}</div>
              </div>
              <button type="button" className="m-btn ghost" style={{ minHeight: 36, padding: "0 12px", fontSize: 14 }} onClick={() => void del(s)}>{T.adminDelete}</button>
            </li>
          ))}
        </ul>
      )}
      {data.usage.length > 0 && (
        <details>
          <summary className="m-lbl" style={{ cursor: "pointer" }}>{T.adminUsage}</summary>
          <table style={{ width: "100%", fontSize: 13.5, borderCollapse: "collapse" }}>
            <tbody>{data.usage.map((u) => <tr key={`${u.day}${u.key}`}><td dir="ltr" style={{ textAlign: "right" }}>{u.day}</td><td>{u.key}</td><td className="l-num">{u.n}</td></tr>)}</tbody>
          </table>
        </details>
      )}
    </div>
  );
}
