/** פס היועץ – אותו רכיב בכל מקום (spec 5.5). מיקרופון רק אם נתמך (9.16). */
import { useEffect, useRef, useState } from "react";
import { sendQuestion } from "../../lib/advisor";
import { whenLabel } from "../../lib/format";
import { he } from "../../i18n/he";
import { useApp } from "../../state/store";
import { Mark } from "./Mark";

type SR = { lang: string; interimResults: boolean; onresult: (e: any) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };
const SRCtor: (new () => SR) | undefined = (globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition;

export function AdvisorBar({ greeting, suggestions, compact = false, autoFocus = false }: { greeting?: string; suggestions: string[]; compact?: boolean; autoFocus?: boolean }) {
  const draft = useApp((s) => s.draft);
  const busy = useApp((s) => s.busy);
  const place = useApp((s) => s.place);
  const time = useApp((s) => s.time);
  const set = useApp((s) => s.set);
  const input = useRef<HTMLInputElement>(null);
  const [listening, setListening] = useState(false);
  const rec = useRef<SR | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT") { e.preventDefault(); input.current?.focus(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const submit = (q = draft) => { if (q.trim()) void sendQuestion(q); };

  const mic = () => {
    if (!SRCtor) return;
    if (listening) { rec.current?.stop(); return; }
    try {
      const r = new SRCtor();
      r.lang = "he-IL"; r.interimResults = true;
      r.onresult = (e) => set({ draft: Array.from(e.results as ArrayLike<any>).map((x) => x[0].transcript).join("") });
      r.onend = () => { setListening(false); input.current?.focus(); }; // הטקסט בשדה לאישור או תיקון
      r.onerror = () => setListening(false);
      rec.current = r; r.start(); setListening(true);
    } catch { setListening(false); }
  };

  const chip = place || time ? `📍 ${place?.name ?? he.now}${time ? ` · ${whenLabel(Date.parse(time.from))}` : ""}` : null;

  return (
    <div className="w-full">
      {greeting && !compact && (
        <div className="mb-3 flex items-center gap-3">
          <Mark size={40} thinking={busy || listening} />
          <p className="font-display text-xl font-medium leading-snug">{listening ? he.listening : greeting}</p>
        </div>
      )}
      {chip && compact && (
        <button type="button" onClick={() => set({ time: null, range: null, askTime: null })} className="mb-2 text-sm text-soft hover:underline" title={he.clearContext}>
          {chip}
        </button>
      )}
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex items-center gap-2">
        {compact && <Mark size={28} thinking={busy || listening} />}
        <div className="relative flex-1">
          <input
            ref={input}
            value={draft}
            onChange={(e) => set({ draft: e.target.value.slice(0, 300) })}
            placeholder={listening ? he.listening : place ? he.askAboutPlace(place.name) : he.askPlaceholder}
            aria-label={he.askPlaceholder}
            autoFocus={autoFocus}
            enterKeyHint="send"
            className="ring-accent h-12 w-full rounded-2xl border border-[color-mix(in_srgb,var(--atm-ink)_14%,transparent)] bg-[color-mix(in_srgb,var(--glass)_60%,white_40%)] px-4 text-[16px] outline-none placeholder:text-soft focus:border-[var(--atm-accent)] dark:bg-transparent"
          />
        </div>
        {SRCtor && (
          <button type="button" onClick={mic} aria-label={he.mic} aria-pressed={listening}
            className={`ring-accent grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-xl ${listening ? "bg-accent text-white" : "chip !p-0"}`}>🎤</button>
        )}
        <button type="submit" disabled={busy || !draft.trim()} aria-label={he.send}
          className="ring-accent bg-accent grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-xl text-white transition-opacity disabled:opacity-40">↑</button>
      </form>
      {suggestions.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button key={s} type="button" className="chip ring-accent" disabled={busy} onClick={() => submit(s)}>{s}</button>
          ))}
        </div>
      )}
    </div>
  );
}
