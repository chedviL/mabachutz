/** spec 13 – מסך סגור בשבת ובחג. שקט, בלי נתונים ובלי פעולות. */
import { useEffect } from "react";
import { he } from "../i18n/he";
import { Wordmark } from "../ui/parts";

export function Closed({ kind }: { kind: "shabbat" | "chag" }) {
  useEffect(() => { document.documentElement.dataset.tod = "night"; }, []);
  return (
    <main className="l-stage grid h-full place-items-center p-6 text-center">
      <div>
        <Wordmark size={22} />
        <p className="l-display m-0 mt-8 text-[44px] leading-tight">{kind === "chag" ? he.chagSameach : he.shabbatShalom}</p>
        <p className="m-0 mt-3 text-[17px] l-soft">{he.closedShabbat}</p>
      </div>
    </main>
  );
}
