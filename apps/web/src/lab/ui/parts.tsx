/** אבני בניין משותפות – כולן צורכות טוקנים סמנטיים בלבד */
import { motion } from "motion/react";
import { type ReactNode, useId, useState } from "react";
import type { Kind } from "../fixtures";
import { t as T } from "../texts";
import { Ic } from "./Icons";

/** כיתוב המותג – טיפוגרפי בלבד, בלי סימן שאלה ובלי סמל מזג אוויר. הלוגו ייגזר בהמשך. */
export function Wordmark({ size = 21 }: { size?: number }) {
  return (
    <span className="l-title select-none whitespace-nowrap" style={{ fontSize: size, lineHeight: 1 }} aria-label={T.brand}>
      {T.brand}
    </span>
  );
}

/** מקום שמור לדמות היועץ – סמל זמני (spec 15.6א) */
export const Mark = ({ thinking }: { thinking?: boolean }) => <span className={`l-mark ${thinking ? "is-thinking" : ""}`} aria-hidden />;

export const Deg = ({ v, className = "" }: { v: number; className?: string }) => (
  <span className={`l-num ${className}`}>{Math.round(v)}°</span>
);

export function KindTag({ kind, children }: { kind: Kind; children?: ReactNode }) {
  return <span className="l-tag" data-kind={kind}><i aria-hidden />{T.kinds[kind]}{children ? <> · {children}</> : null}</span>;
}

/** טקסט שנכתב בהדרגה – מילה אחר מילה (spec 7.4 "ממתינים לתשובה") */
export function Words({ text, delay = 0, step = 35 }: { text: string; delay?: number; step?: number }) {
  return (
    <>
      {text.split(" ").map((w, i) => (
        <span key={`${i}${w}`} className="l-word" style={{ animationDelay: `${delay + i * step}ms` }}>{w}{" "}</span>
      ))}
    </>
  );
}

export function AskField({ onAsk, compact, placeholder = T.ui.ask }: { onAsk?: (q: string) => void; compact?: boolean; placeholder?: string }) {
  const [q, setQ] = useState("");
  const id = useId();
  return (
    <form className="l-field" style={compact ? { minHeight: 48 } : undefined} onSubmit={(e) => { e.preventDefault(); if (q.trim()) { onAsk?.(q.trim()); setQ(""); } }}>
      <label htmlFor={id} className="sr-only">{placeholder}</label>
      <input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} autoComplete="off" enterKeyHint="send" />
      <button type="button" className="l-icon-btn" aria-label={T.ui.mic} style={{ width: 40, height: 40 }}><Ic.mic size={20} /></button>
      <button type="submit" className="l-send" aria-label={T.ui.send} disabled={!q.trim()}><Ic.send size={20} /></button>
    </form>
  );
}

export function Chips({ items, onPick }: { items: readonly string[]; onPick?: (q: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((s) => <button key={s} type="button" className="l-chip" onClick={() => onPick?.(s)}>{s}</button>)}
    </div>
  );
}

/** בורר מקטעים עם מחוון שמחליק (layoutId) */
export function Seg<K extends string>({ value, options, onChange, label }: { value: K; options: { k: K; label: ReactNode }[]; onChange: (k: K) => void; label: string }) {
  const gid = useId();
  return (
    <div className="l-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.k} type="button" aria-pressed={value === o.k} onClick={() => onChange(o.k)}>
          {value === o.k && <motion.span layoutId={gid} className="ind" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** כניסה רכה של רכיב */
export const enter = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.36, ease: [0.22, 1, 0.36, 1] as const } },
  exit: { opacity: 0, y: 6, transition: { duration: 0.18 } },
};
