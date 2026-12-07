/**
 * אזהרות רשמיות (spec 10.11, כלל 7): הנוסח כלשונו, ראשון, עם קישור למקור.
 * כשהמקור לא נקרא – אומרים זאת במפורש. לעולם לא מציגים "אין אזהרות" שלא נבדק.
 */
import type { Alert } from "@mabachutz/core/contracts";
import { useState } from "react";
import { he } from "../../i18n/he";
import { useData } from "../../lib/data";
import { whenLabel } from "../../lib/format";
import { Ic } from "../../ui/Icons";

type A = Pick<Alert, "title" | "text" | "level" | "url"> & { until?: string | null };

/** כרטיס אזהרה. compact: שורת כותרת שנפתחת לנוסח המלא */
export function AlertCard({ a, compact = false }: { a: A; compact?: boolean }) {
  const [open, setOpen] = useState(!compact);
  const head = (
    <>
      <span className="l-alert-ic"><Ic.alert size={18} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] l-soft">{he.alerts.title}{a.level ? ` · ${he.alerts.level[a.level]}` : ""}</span>
        <span className="block l-strong leading-snug text-[15px]">{a.title}</span>
      </span>
      {compact && <Ic.chevron size={16} className="l-soft mt-1" style={{ transform: open ? "rotate(90deg)" : "rotate(-90deg)", transition: "transform var(--t-fast)" }} />}
    </>
  );
  return (
    <section className="l-alert" data-level={a.level ?? "none"} role="note" aria-label={he.alerts.title}>
      {compact
        ? <button type="button" className="flex w-full items-start gap-2.5 text-start" aria-expanded={open} onClick={() => setOpen(!open)}>{head}</button>
        : <div className="flex items-start gap-2.5">{head}</div>}
      {open && (
        <div className="ps-[30px]">
          <p className="m-0 mt-1.5 text-[14.5px] leading-relaxed">{a.text}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
            {a.until && <span className="l-soft">{he.alerts.until(whenLabel(Date.parse(a.until)))}</span>}
            <a className="l-link inline-flex items-center gap-1" href={a.url} target="_blank" rel="noopener noreferrer">{he.alerts.open}<Ic.external size={13} /></a>
          </div>
        </div>
      )}
    </section>
  );
}

/** פס עליון: כל האזהרות הארציות בתוקף, או הודעה שהמקור לא זמין */
export function AlertBanner() {
  const meta = useData((s) => s.meta);
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  if (!meta || hidden) return null;
  const now = Date.now();
  const list = (meta.alerts ?? []).filter((a) => !a.until || Date.parse(a.until) > now);
  if (meta.alertsOk === false) {
    return (
      <div className="l-banner" role="status">
        <Ic.info size={17} /><span>{he.alerts.unavailable}</span>
        <button type="button" className="l-icon-btn" style={{ width: 30, height: 30 }} aria-label={he.close} onClick={() => setHidden(true)}><Ic.close size={15} /></button>
      </div>
    );
  }
  if (!list.length) return null;
  const top = list[0]!;
  return (
    <div className="l-banner is-alert" data-level={top.level ?? "none"} role="region" aria-label={he.alerts.titles(list.length)}>
      <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-start" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="l-alert-ic"><Ic.alert size={17} /></span>
        <span className="l-strong whitespace-nowrap">{he.alerts.titles(list.length)}:</span>
        <span className="truncate">{top.title}</span>
        <Ic.chevron size={16} style={{ transform: open ? "rotate(90deg)" : "rotate(-90deg)", transition: "transform var(--t-fast)", flex: "none" }} />
      </button>
      {open && <div className="l-banner-body">{list.map((a) => <AlertCard key={a.id} a={a} />)}</div>}
    </div>
  );
}
