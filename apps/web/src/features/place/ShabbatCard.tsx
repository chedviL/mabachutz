/** spec 10.10 – כרטיס שבת: מחמישי 18:00 ועד הכניסה */
import type { Cell, Hour } from "@mabachutz/core/contracts";
import { CLOTHING_LABEL, clothingFor } from "@mabachutz/core/rules";
import { ilParts, ilToDate } from "@mabachutz/core/time";
import { he } from "../../i18n/he";
import { useData } from "../../lib/data";
import { hhmm } from "../../lib/format";
import { useApp } from "../../state/store";
import { WxIcon } from "../../ui/Icons";
import { Deg } from "../../ui/parts";

export function showShabbatCard(nowMs = Date.now()): boolean {
  const sh = useData.getState().meta?.shabbat?.[0];
  if (!sh) return false;
  if (nowMs >= Date.parse(sh.in)) return false;
  const p = ilParts(new Date(nowMs));
  const wd = new Date(`${p.date}T12:00:00Z`).getUTCDay();
  return (wd === 4 && p.hour >= 18) || wd === 5;
}

export function ShabbatCard({ cell }: { cell: Cell }) {
  const meta = useData((s) => s.meta);
  const place = useApp((s) => s.place);
  const list = meta?.shabbat ?? [];
  if (!list.length || !place) return null;
  const near = [...list].sort((a, b) => Math.hypot(a.lat - place.lat, a.lon - place.lon) - Math.hypot(b.lat - place.lat, b.lon - place.lon))[0]!;
  const tin = Date.parse(near.in), tout = Date.parse(near.out);
  const sat = ilParts(new Date(tout)).date;
  const slot = (from: number, to: number) => cell.hourly.filter((h) => { const t = Date.parse(h.at); return t >= from && t < to; });
  const at = (hr: number) => ilToDate(sat, hr).getTime();
  const parts: Hour[][] = [slot(tin, tin + 4 * 3600_000), slot(at(8), at(11)), slot(at(12), at(15)), slot(tout, tout + 3 * 3600_000)];
  const cl = parts[1]!.length ? clothingFor(parts[1]!) : null;
  return (
    <section className="l-card-line p-4" aria-label={he.shabbat.title}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="l-title m-0 text-[17px]">{he.shabbat.title}</h3>
        <span className="text-[13px] l-soft">{he.shabbat.inOut(near.city, hhmm(near.in), hhmm(near.out))}</span>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1 text-center">
        {parts.map((hs, i) => {
          if (!hs.length) return <div key={i} />;
          const t = hs.reduce((s, h) => s + h.t, 0) / hs.length;
          const rp = Math.max(...hs.map((h) => h.rainProb));
          return (
            <div key={i}>
              <div className="text-[12.5px] l-soft">{he.shabbat.parts[i]}</div>
              <div className="my-1 flex justify-center text-accent"><WxIcon code={hs[Math.floor(hs.length / 2)]!.code} night={i === 0 || i === 3} size={24} /></div>
              <Deg v={t} className="l-strong" />
              {rp >= 30 && <div className="text-[12px] l-soft"><span className="l-num">{rp}%</span></div>}
            </div>
          );
        })}
      </div>
      {cl && <p className="m-0 mt-3 text-[14.5px]">{he.shabbat.shul}: <b>{CLOTHING_LABEL[cl.level]}</b></p>}
      <p className="m-0 mt-1 text-[12.5px] l-soft">{he.shabbat.note}</p>
    </section>
  );
}
