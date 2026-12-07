/** פס היועץ במסך הכניסה (spec 7.0, 5.6) – הדבר הראשון שהעין פוגשת */
import type { Scenario } from "../fixtures";
import { AskField, Chips, Mark } from "./parts";

export function EntryAdvisor({ sc, onAsk }: { sc: Scenario; onAsk?: (q: string) => void }) {
  return (
    <div className="l-panel w-full p-4 sm:p-5" style={{ maxWidth: 640, background: "var(--glass-strong)" }}>
      <div className="mb-3 flex items-center gap-3">
        <Mark />
        <p className="m-0 text-[17.5px] leading-snug">{sc.greeting}</p>
      </div>
      <AskField onAsk={onAsk} />
      <div className="mt-3"><Chips items={sc.suggestions} onPick={onAsk} /></div>
    </div>
  );
}
