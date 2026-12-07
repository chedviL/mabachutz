/** אבני בניין משותפות – כולן צורכות טוקנים סמנטיים בלבד (styles/tokens.css) */
import { motion } from "motion/react";
import { type ReactNode, useId } from "react";
import { he } from "../i18n/he";

/** כיתוב המותג – טיפוגרפי בלבד, בלי סימן שאלה ובלי סמל מזג אוויר (הלוגו עוד לא עוצב) */
export function Wordmark({ size = 21 }: { size?: number }) {
  return (
    <span className="l-wordmark select-none whitespace-nowrap" style={{ fontSize: size }} aria-label={he.appName}>
      <span>מה</span> <span className="l-wordmark-b">בחוץ</span>
    </span>
  );
}

/** סמל היועץ – זמני (spec 15.6א: לא לעצב בלי בקשה) */
export const Mark = ({ thinking, size }: { thinking?: boolean; size?: number }) => (
  <span className={`l-mark ${thinking ? "is-thinking" : ""}`} style={size ? { width: size, height: size } : undefined} aria-hidden />
);

export const Deg = ({ v, className = "" }: { v: number; className?: string }) => (
  <span className={`l-num ${className}`}>{Math.round(v) === 0 ? 0 : Math.round(v)}°</span>
);

export function KindTag({ kind, children }: { kind: "forecast" | "observation" | "estimate"; children?: ReactNode }) {
  return <span className="l-tag" data-kind={kind}><i aria-hidden />{he.kinds[kind]}{children ? <> · {children}</> : null}</span>;
}

/** טקסט שנכתב בהדרגה – מילה אחר מילה */
export function Words({ text, delay = 0, step = 28 }: { text: string; delay?: number; step?: number }) {
  return (
    <>
      {text.split(" ").map((w, i) => (
        <span key={`${i}${w}`} className="l-word" style={{ animationDelay: `${delay + i * step}ms` }}>{w}{" "}</span>
      ))}
    </>
  );
}

/** בורר מקטעים עם מחוון שמחליק */
export function Seg<K extends string>({ value, options, onChange, label }: { value: K; options: { k: K; label: ReactNode; title?: string }[]; onChange: (k: K) => void; label: string }) {
  const gid = useId();
  return (
    <div className="l-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.k} type="button" aria-pressed={value === o.k} onClick={() => onChange(o.k)} title={o.title} aria-label={o.title}>
          {value === o.k && <motion.span layoutId={gid} className="ind" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export const ease = [0.22, 1, 0.36, 1] as const;
/** כניסה רכה של רכיב */
export const enter = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.36, ease } },
  exit: { opacity: 0, y: 6, transition: { duration: 0.18 } },
};
