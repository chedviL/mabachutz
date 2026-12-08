/**
 * שירות המיילים באתר (12א): חלון הזמנה עדין, חלון הטופס, פריט קבוע בתפריט, וקליטת קישורים ממיילים (#q, #m).
 * מוצג רק כשהשרת זמין – אחרת לא קיים בכלל. לא נוגע במפה ולא בשיחה.
 */
import { MAIL_TEXTS } from "@mabachutz/mail/texts";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { useMobile, reducedMotion } from "../../lib/hooks";
import { useApp } from "../../state/store";
import { countHit, useMailAvailable } from "./api";
import { SubscribeForm } from "./SubscribeForm";
import { inviteAction, loadMemory, openMailForm, useInviteTimer, useMailUi } from "./useInvite";
import "./mail.css";

const T = MAIL_TEXTS.site;

export function MailIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.6" />
      <path d="m4.5 7.5 7.5 5.6 7.5-5.6" />
    </svg>
  );
}

/** קישור ממייל: #m= סוג המייל (מונה מצטבר בלבד), #q= שאלה מוכנה בשדה – לא נשלחת לבד (12א.7) */
function useMailLinkIn() {
  useEffect(() => {
    const h = new URLSearchParams(location.hash.slice(1));
    const m = h.get("m"), q = h.get("q");
    if (m && /^[a-z-]{2,20}$/.test(m)) countHit(m);
    if (q && !useApp.getState().draft) useApp.getState().set({ draft: q.slice(0, 200) });
  }, []);
}

export function MailFeature() {
  const ok = useMailAvailable();
  const open = useMailUi((s) => s.open);
  useMailLinkIn();
  useInviteTimer(ok);
  if (!ok) return null;
  return (
    <AnimatePresence>
      {open === "invite" && <Invite key="invite" />}
      {open === "form" && <FormDialog key="form" />}
    </AnimatePresence>
  );
}

/** פריט בתפריט – הדרך הקבועה להירשם, גם למי שסגר את החלון */
export function MailMenuItem({ onPick }: { onPick: () => void }) {
  const ok = useMailAvailable();
  if (!ok) return null;
  return (
    <li style={{ borderTop: "1px solid var(--line)" }}>
      <button type="button" className="l-row flex w-full items-center gap-3 py-3 text-start text-[16px]" onClick={() => { onPick(); openMailForm(); }}>
        <span style={{ color: "var(--accent)" }}><MailIcon size={20} /></span>
        <span className="flex-1">{T.menuEntryLong}</span>
      </button>
    </li>
  );
}

function Invite() {
  const narrow = useMobile();
  const place = useApp((s) => s.place ?? s.home);
  const set = useMailUi((s) => s.set);
  const act = (a: "close" | "later" | "no-thanks") => { inviteAction(a); set({ open: null }); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") act("close"); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <InviteCard narrow={narrow} place={place?.name ?? null} showNever={loadMemory().shows > 1}
    onYes={() => set({ open: "form", fromInvite: true })} onAction={act} />;
}

/** חלון ההזמנה עצמו – תצוגה בלבד (משמש גם את מעבדת המיילים) */
export function InviteCard({ narrow, place, showNever, onYes, onAction, style }: {
  narrow: boolean; place: string | null; showNever: boolean; onYes: () => void; onAction: (a: "close" | "later" | "no-thanks") => void; style?: React.CSSProperties;
}) {
  const rm = reducedMotion();
  const act = onAction;
  return (
    <motion.aside role="dialog" aria-modal={false} aria-labelledby="m-inv-t" aria-describedby="m-inv-b" style={style}
      className={`m-card m-invite${narrow ? " is-mobile" : ""}`}
      initial={rm ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={rm ? { opacity: 0 } : { opacity: 0, y: 16 }}
      transition={{ duration: rm ? 0.15 : 0.55, ease: [0.22, 1, 0.36, 1] }}>
      <button type="button" className="m-x" aria-label={T.close} onClick={() => act("close")}>✕</button>
      <div className="m-scroll" style={{ padding: narrow ? "22px 20px 18px" : "22px 22px 18px" }}>
        <Preview place={place} />
        <h2 id="m-inv-t" className="m-title">{T.inviteTitle}</h2>
        <p id="m-inv-b" className="m-body">{place ? T.inviteBodyPlace(place) : T.inviteBody}</p>
        <div className="m-actions">
          <button type="button" className="m-btn" onClick={onYes}>{T.inviteYes}</button>
          <button type="button" className="m-btn ghost" onClick={() => act("later")}>{T.inviteLater}</button>
          {showNever &&<button type="button" className="m-link" onClick={() => act("no-thanks")}>{T.inviteNever}</button>}
        </div>
        <p className="m-promise">{T.invitePromise}</p>
      </div>
    </motion.aside>
  );
}

/** המחשה קטנה של מייל – בלי תמונות, רק מהטוקנים של האתר */
function Preview({ place }: { place: string | null }) {
  const rm = reducedMotion();
  return (
    <motion.div className="m-preview" aria-hidden initial={rm ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: rm ? 0 : 0.18, duration: 0.5 }}>
      <span className="mail-ic"><MailIcon size={18} /></span>
      <div className="from"><span className="dot">✦︎</span><b>{MAIL_TEXTS.senderName}</b><span>· {MAIL_TEXTS.series.shabbat}</span></div>
      <div className="subj">{T.previewSubject(place)}</div>
      <div className="line">{T.previewLine1} · {T.previewLine2}</div>
      <div className="bars">{[38, 62, 80, 70, 52, 44].map((h, i) => <motion.span key={i} initial={rm ? false : { height: 4 }} animate={{ height: `${h}%` }} transition={{ delay: rm ? 0 : 0.3 + i * 0.06, duration: 0.5, ease: [0.22, 1, 0.36, 1] }} />)}</div>
    </motion.div>
  );
}

function FormDialog() {
  const narrow = useMobile();
  const { set, fromInvite } = useMailUi();
  const subscribed = useRef(false);
  const close = () => {
    if (!subscribed.current && fromInvite) inviteAction("close");
    set({ open: null });
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rm = reducedMotion();
  return (
    <motion.div className="fixed inset-0 z-50 flex justify-center bg-black/25" style={{ alignItems: narrow ? "flex-end" : "center", padding: narrow ? 0 : 16 }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
      <motion.div role="dialog" aria-modal aria-labelledby="m-form-t" className="m-card flex flex-col"
        style={{ width: narrow ? "100%" : 540, maxWidth: "100%", maxHeight: narrow ? "94dvh" : "calc(100dvh - 32px)", borderRadius: narrow ? "24px 24px 0 0" : undefined, background: "var(--glass-strong)" }}
        initial={rm ? { opacity: 0 } : narrow ? { y: "100%" } : { opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={rm ? { opacity: 0 } : narrow ? { y: "100%" } : { opacity: 0, y: 12 }}
        transition={narrow && !rm ? { type: "spring", stiffness: 380, damping: 40 } : { duration: rm ? 0.15 : 0.4, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}>
        <button type="button" className="m-x" aria-label={T.close} onClick={close}>✕</button>
        <div className="m-scroll" style={{ padding: narrow ? "22px 18px max(18px, env(safe-area-inset-bottom))" : "26px 28px 24px" }}>
          <div className="m-eyebrow" style={{ display: "flex", alignItems: "center", gap: 6 }}><MailIcon size={16} />{MAIL_TEXTS.brand}</div>
          <h2 id="m-form-t" className="m-title" style={{ marginBottom: 14 }}>{T.formTitle}</h2>
          <SubscribeForm onDone={() => set({ open: null })} onSubscribed={() => { subscribed.current = true; inviteAction("subscribed"); }} />
        </div>
      </motion.div>
    </motion.div>
  );
}
