/** spec 10.10 – כרטיס שבת: מחמישי 18:00 ועד הכניסה, ראשון בחלון */
import type { Cell } from "@mabachutz/core/contracts";
import { clothingFor, CLOTHING_LABEL } from "@mabachutz/core/rules";
import { ilParts } from "@mabachutz/core/time";
import { useData } from "../../lib/data";
import { deg, hhmm } from "../../lib/format";
import { CODE, he } from "../../i18n/he";
import { useApp } from "../../state/store";

export function showShabbatCard(nowMs = Date.now()): boolean {
  const sh = useData.getState().meta?.shabbat?.[0];
  if (!sh) return false;
  const tin = Date.parse(sh.in);
  if (nowMs >= tin) return false;
  const { hour } = ilParts(new Date(nowMs));
  const wd = new Date(nowMs + 2 * 3600_000).getUTCDay();
  return (wd === 4 && hour >= 18) || wd === 5;
}

export function ShabbatCard({ cell }: { cell: Cell }) {
  const meta = useData((s) => s.meta);
  const place = useApp((s) => s.place);
  const list = meta?.shabbat ?? [];
  if (!list.length || !place) return null;
  const near = [...list].sort((a, b) => Math.hypot(a.lat - place.lat, a.lon - place.lon) - Math.hypot(b.lat - place.lat, b.lon - place.lon))[0]!;
  const tin = Date.parse(near.in), tout = Date.parse(near.out);
  const slot = (from: number, to: number) => cell.hourly.filter((h) => { const t = Date.parse(h.at); return t >= from && t < to; });
  const fri = ilParts(new Date(tin)).date, sat = ilParts(new Date(tout)).date;
  const at = (d: string, hr: number) => Date.parse(`${d}T${String(hr - 2).padStart(2, "0")}:00:00Z`);
  const parts = [slot(tin, at(sat, 0) + 3 * 3600_000), slot(at(sat, 8), at(sat, 11)), slot(at(sat, 12), at(sat, 15)), slot(tout, tout + 3 * 3600_000)];
  void fri;
  const morning = parts[1]!;
  const cl = morning.length ? clothingFor(morning) : null;
  return (
    <section className="rounded-2xl border border-[color-mix(in_srgb,var(--atm-accent)_30%,transparent)] p-3">
      <h3 className="font-display font-semibold">🕯️ {he.shabbat.title}</h3>
      <p className="text-sm">{he.shabbat.inOut(near.city, hhmm(near.in), hhmm(near.out))}</p>
      <div className="mt-2 grid grid-cols-4 gap-1 text-center text-sm">
        {parts.map((hs, i) => {
          if (!hs.length) return <div key={i} />;
          const t = Math.round(hs.reduce((s, h) => s + h.t, 0) / hs.length);
          const rp = Math.max(...hs.map((h) => h.rainProb));
          return (
            <div key={i}>
              <div className="text-xs text-soft">{he.shabbat.parts[i]}</div>
              <div aria-hidden>{CODE[hs[Math.floor(hs.length / 2)]!.code][0]}</div>
              <div className="num font-semibold">{deg(t)}</div>
              {rp >= 30 && <div className="num text-xs text-accent">{rp}%</div>}
            </div>
          );
        })}
      </div>
      {cl && <p className="mt-2 text-sm">לבית הכנסת בבוקר: <b>{CLOTHING_LABEL[cl.level]}</b></p>}
      <p className="mt-1 text-xs text-soft">{he.shabbat.note}</p>
    </section>
  );
}
