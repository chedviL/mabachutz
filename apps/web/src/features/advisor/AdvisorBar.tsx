/** פס היועץ – אותו רכיב בכל מקום (spec 5.5): בכניסה, בחלון המקום ובגיליון. */
import { useEffect, useId, useRef } from "react";
import { he } from "../../i18n/he";
import { sendQuestion } from "../../lib/advisor";
import { useApp } from "../../state/store";
import { Ic } from "../../ui/Icons";
import { Mark } from "../../ui/parts";

export function AskField({ compact = false, autoFocus = false }: { compact?: boolean; autoFocus?: boolean }) {
  const draft = useApp((s) => s.draft);
  const busy = useApp((s) => s.busy);
  const place = useApp((s) => s.place);
  const set = useApp((s) => s.set);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = document.activeElement?.tagName;
      if (e.key === "/" && t !== "INPUT" && t !== "TEXTAREA") { e.preventDefault(); input.current?.focus(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const placeholder = compact ? (place ? he.askAboutPlace(place.name) : he.askShort) : he.askPlaceholder;
  return (
    <form className="l-field" style={compact ? { minHeight: 50 } : undefined}
      onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void sendQuestion(draft); }}>
      <label htmlFor={id} className="sr-only">{he.askPlaceholder}</label>
      <input ref={input} id={id} value={draft} onChange={(e) => set({ draft: e.target.value.slice(0, 300) })}
        placeholder={placeholder} autoComplete="off" enterKeyHint="send" autoFocus={autoFocus} maxLength={300} />
      <button type="submit" className="l-send" aria-label={he.send} disabled={busy || !draft.trim()}><Ic.send size={20} /></button>
    </form>
  );
}

export function Chips({ items }: { items: string[] }) {
  const busy = useApp((s) => s.busy);
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((s) => <button key={s} type="button" className="l-chip" disabled={busy} onClick={() => void sendQuestion(s)}>{s}</button>)}
    </div>
  );
}

/** מסך הכניסה (spec 7.0, 5.6) – הדבר הראשון שהעין פוגשת */
export function EntryAdvisor({ greeting, suggestions, autoFocus }: { greeting: string; suggestions: string[]; autoFocus?: boolean }) {
  const busy = useApp((s) => s.busy);
  return (
    <div className="l-panel w-full p-4 sm:p-5" style={{ background: "var(--glass-strong)" }}>
      <div className="mb-3 flex items-center gap-3">
        <Mark thinking={busy} />
        <p className="m-0 text-[17.5px] leading-snug">{greeting}</p>
      </div>
      <AskField autoFocus={autoFocus} />
      <div className="mt-3"><Chips items={suggestions} /></div>
    </div>
  );
}
