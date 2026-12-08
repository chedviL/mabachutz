/**
 * בחירת מקומות וסוגי עדכון – משותף לטופס ההצטרפות ולדף ניהול ההעדפות.
 * ההעדפות המתקדמות (שעה, מועד, התאמה אישית) מוסתרות מאחורי "עוד אפשרויות" – לא בזרימה הראשונה.
 */
import { searchPlaces } from "@mabachutz/advisor/places";
import { MAIL_CONFIG } from "@mabachutz/mail/config";
import type { MailKind, MailPlace, MailPrefs } from "@mabachutz/mail/contracts";
import { MAIL_TEXTS } from "@mabachutz/mail/texts";
import type { Place } from "@mabachutz/core/contracts";
import { useId, useMemo, useState } from "react";

const T = MAIL_TEXTS.site;
const KIND_ORDER: MailKind[] = ["shabbat", "weekly", "changes", "special", "chag", "daily"];

export function PlacesField({ value, onChange, places, error }: { value: MailPlace[]; onChange: (v: MailPlace[]) => void; places: Place[]; error?: string | undefined }) {
  const [adding, setAdding] = useState(value.length === 0);
  const [q, setQ] = useState("");
  const id = useId();
  const results = useMemo(() => (q.trim() ? searchPlaces(q, places, 5).filter((p) => !value.some((v) => v.cell === p.cell && v.name === p.name)) : []), [q, places, value]);
  const add = (p: Place) => { onChange([...value, { id: p.id, name: p.name, cell: p.cell }]); setQ(""); setAdding(false); };
  return (
    <div>
      <span className="m-lbl" id={`${id}-l`}>{T.places}</span>
      <div className="m-chips" role="group" aria-labelledby={`${id}-l`}>
        {value.map((p) => (
          <span key={`${p.cell}-${p.name}`} className="m-chip">
            {p.name}
            <button type="button" aria-label={T.removePlace(p.name)} onClick={() => { const v = value.filter((x) => x !== p); onChange(v); if (!v.length) setAdding(true); }}>✕</button>
          </span>
        ))}
        {!adding && value.length < MAIL_CONFIG.maxPlaces && (
          <button type="button" className="m-chip add" onClick={() => setAdding(true)}>{T.addPlace}</button>
        )}
      </div>
      {adding && (
        <div style={{ marginTop: value.length ? 8 : 0 }}>
          <input className="m-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={T.placeSearchPh} aria-label={T.placeSearchPh}
            aria-invalid={!!error && !value.length} autoComplete="off"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (results[0]) add(results[0]); } if (e.key === "Escape" && value.length) { e.stopPropagation(); setAdding(false); } }} />
          {results.length > 0 && (
            <div className="m-suggest" role="listbox" aria-label={T.places}>
              {results.map((p) => <button key={p.id} type="button" role="option" aria-selected={false} onClick={() => add(p)}>{p.name}</button>)}
            </div>
          )}
        </div>
      )}
      {error && !value.length && <div className="m-err" role="alert">{error}</div>}
    </div>
  );
}

export function KindsField({ prefs, onChange, error }: { prefs: MailPrefs; onChange: (p: MailPrefs) => void; error?: string | undefined }) {
  const id = useId();
  return (
    <div>
      <span className="m-lbl" id={`${id}-l`}>{T.whatToGet}</span>
      <div className="m-kinds" role="group" aria-labelledby={`${id}-l`}>
        {KIND_ORDER.map((k) => {
          const on = prefs.types[k];
          return (
            <label key={k} className={`m-kind${on ? " on" : ""}`}>
              <input type="checkbox" checked={on} onChange={(e) => onChange({ ...prefs, types: { ...prefs.types, [k]: e.target.checked } })} />
              <span className="box" aria-hidden>{on ? "✓" : ""}</span>
              <span><b>{MAIL_TEXTS.kinds[k].title}</b><small>{MAIL_TEXTS.kinds[k].desc}</small></span>
            </label>
          );
        })}
      </div>
      {error && <div className="m-err" role="alert">{error}</div>}
    </div>
  );
}

function Pills<K extends string>({ label, value, opts, onChange }: { label: string; value: K | undefined; opts: Record<K, string>; onChange: (k: K) => void }) {
  return (
    <div className="m-optrow">
      <span className="m-lbl" style={{ margin: 0 }}>{label}</span>
      <span className="m-pills" role="group" aria-label={label}>
        {(Object.keys(opts) as K[]).map((k) => (
          <button key={k} type="button" className="m-pill" aria-pressed={value === k} onClick={() => onChange(k)}>{opts[k]}</button>
        ))}
      </span>
    </div>
  );
}

export function MoreOptions({ prefs, onChange }: { prefs: MailPrefs; onChange: (p: MailPrefs) => void }) {
  const [open, setOpen] = useState(false);
  const prof = prefs.profile ?? {};
  const acts = prof.activities ?? [];
  return (
    <div>
      <button type="button" className="m-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? T.less : T.more}</button>
      {open && (
        <div className="m-more" style={{ marginTop: 8 }}>
          {prefs.types.daily && (
            <div className="m-optrow">
              <label className="m-lbl" style={{ margin: 0 }} htmlFor="m-dh">{T.dailyHour}</label>
              <select id="m-dh" className="m-select" value={prefs.dailyHour} onChange={(e) => onChange({ ...prefs, dailyHour: Number(e.target.value) })}>
                {MAIL_CONFIG.dailyHours.map((h) => <option key={h} value={h}>{T.dailyHourLabel(h)}</option>)}
              </select>
            </div>
          )}
          {prefs.types.weekly && <Pills label={T.weeklyWhen} value={prefs.weeklyWhen} opts={T.weeklyWhenOpts} onChange={(k) => onChange({ ...prefs, weeklyWhen: k })} />}
          {prefs.types.shabbat && <Pills label={T.shabbatWhen} value={prefs.shabbatWhen} opts={T.shabbatWhenOpts} onChange={(k) => onChange({ ...prefs, shabbatWhen: k })} />}
          <span className="m-lbl" style={{ marginBottom: -6 }}>{T.profileTitle}</span>
          <Pills label={T.cold} value={prof.cold} opts={T.coldOpts} onChange={(k) => onChange({ ...prefs, profile: { ...prof, cold: k } })} />
          <label className="m-consent" style={{ fontSize: 14.5 }}>
            <input type="checkbox" checked={!!prof.kids} onChange={(e) => onChange({ ...prefs, profile: { ...prof, kids: e.target.checked } })} />
            <span>{T.kids}</span>
          </label>
          <div className="m-optrow">
            <span className="m-lbl" style={{ margin: 0 }}>{T.activities}</span>
            <span className="m-pills">
              {(Object.keys(T.activityOpts) as (keyof typeof T.activityOpts)[]).map((k) => (
                <button key={k} type="button" className="m-pill" aria-pressed={acts.includes(k)}
                  onClick={() => onChange({ ...prefs, profile: { ...prof, activities: acts.includes(k) ? acts.filter((a) => a !== k) : [...acts, k] } })}>{T.activityOpts[k]}</button>
              ))}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export const anyKind = (p: MailPrefs) => Object.values(p.types).some(Boolean);
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
