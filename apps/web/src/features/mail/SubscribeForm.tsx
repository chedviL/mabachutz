/**
 * טופס ההצטרפות (12א.4): מייל, מקום (ממולא מהמקום הנוכחי), מה לשלוח, הסכמה. שם ואפשרויות מתקדמות – רשות.
 * אחרי שליחה: "כמעט שם" – ההרשמה מתחילה רק אחרי לחיצה על הקישור במייל (אישור כפול).
 */
import { DEFAULT_PREFS, type MailPlace, type MailPrefs } from "@mabachutz/mail/contracts";
import { MAIL_TEXTS } from "@mabachutz/mail/texts";
import { useEffect, useRef, useState } from "react";
import { useData } from "../../lib/data";
import { useApp } from "../../state/store";
import { subscribe } from "./api";
import { EMAIL_RE, KindsField, MoreOptions, PlacesField, anyKind } from "./PrefsFields";

const T = MAIL_TEXTS.site;
type Errs = Partial<Record<"email" | "places" | "kinds" | "consent" | "server", string>>;

function initialPlaces(): MailPlace[] {
  const { place, home } = useApp.getState();
  const p = place ?? home;
  if (!p) return [];
  const known = useData.getState().places.find((x) => x.cell === p.cell && x.name === p.name) ?? (p.id ? useData.getState().places.find((x) => x.id === p.id) : undefined);
  return [{ ...(known ? { id: known.id } : {}), name: p.name.slice(0, 60), cell: p.cell }];
}

export function SubscribeForm({ onDone, onSubscribed }: { onDone: () => void; onSubscribed: () => void }) {
  const places = useData((s) => s.places);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<MailPlace[]>(initialPlaces);
  const [prefs, setPrefs] = useState<MailPrefs>(DEFAULT_PREFS);
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [errs, setErrs] = useState<Errs>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const opened = useRef(Date.now());
  const emailRef = useRef<HTMLInputElement>(null);
  // בטלפון לא פותחים מקלדת מיד – קודם רואים את הטופס כולו
  useEffect(() => { if (!matchMedia("(pointer: coarse)").matches) emailRef.current?.focus({ preventScroll: true }); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    const er: Errs = {};
    if (!EMAIL_RE.test(em)) er.email = T.errEmail;
    if (!chosen.length) er.places = T.errPlace;
    if (!anyKind(prefs)) er.kinds = T.errKinds;
    if (!consent) er.consent = T.errConsent;
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    const r = await subscribe({ email: em, ...(name.trim() ? { name: name.trim().slice(0, 30) } : {}), places: chosen, prefs, consent: true, website, fillMs: Date.now() - opened.current });
    setBusy(false);
    if (r.ok) { setSent(em); onSubscribed(); return; }
    setErrs({ server: r.error === "rate" ? T.errRate : r.error === "closed" ? T.errClosed : r.error === "full" ? T.errFull : r.error === "invalid" ? T.errEmail : T.errServer });
  };

  if (sent) {
    return (
      <div className="m-done" role="status">
        <div className="ic" aria-hidden>✉︎</div>
        <h2 className="m-title">{T.sentTitle}</h2>
        <p className="m-body">{T.sentBody(sent)}</p>
        <p className="m-note" style={{ marginTop: 10 }}>{T.sentHint}</p>
        <div className="m-actions" style={{ justifyContent: "center" }}><button type="button" className="m-btn" onClick={onDone}>{T.done}</button></div>
      </div>
    );
  }

  return (
    <form className="m-form" onSubmit={submit} noValidate>
      <div className="m-row2">
        <div>
          <label className="m-lbl" htmlFor="m-email">{T.email}</label>
          <input id="m-email" ref={emailRef} className="m-input" type="email" dir="ltr" inputMode="email" autoComplete="email" placeholder={T.emailPh}
            value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errs.email} aria-describedby={errs.email ? "m-email-e" : undefined} />
          {errs.email && <div id="m-email-e" className="m-err" role="alert">{errs.email}</div>}
        </div>
        <div>
          <label className="m-lbl" htmlFor="m-name">{T.name}</label>
          <input id="m-name" className="m-input" autoComplete="given-name" maxLength={30} placeholder={T.namePh} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      </div>
      <PlacesField value={chosen} onChange={setChosen} places={places} error={errs.places} />
      <KindsField prefs={prefs} onChange={setPrefs} error={errs.kinds} />
      <MoreOptions prefs={prefs} onChange={setPrefs} />
      {/* מלכודת לבוטים – בני אדם לא רואים ולא מגיעים בטאב */}
      <div className="m-hp" aria-hidden><label>אתר<input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" /></label></div>
      <div>
        <label className="m-consent">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-invalid={!!errs.consent} />
          <span>{T.consent}</span>
        </label>
        {errs.consent && <div className="m-err" role="alert">{errs.consent}</div>}
      </div>
      <p className="m-note" style={{ margin: 0 }}>{T.privacy}</p>
      {errs.server && <div className="m-err" role="alert">{errs.server}</div>}
      <div className="m-actions" style={{ marginTop: 0 }}>
        <button type="submit" className="m-btn" disabled={busy}>{busy ? T.sending : T.submit}</button>
      </div>
    </form>
  );
}
