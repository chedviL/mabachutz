/** spec 13 – מסך סגור בשבת ובחג */
import { he } from "../i18n/he";

export function Closed({ kind }: { kind: "shabbat" | "chag" }) {
  return (
    <main className="grid h-full place-items-center p-6 text-center" style={{ background: "linear-gradient(180deg,#0f1d36,#1b2c4a)", color: "#eef3fa" }}>
      <div>
        <p className="font-display text-4xl font-semibold">{kind === "chag" ? he.chagSameach : he.shabbatShalom}</p>
        <p className="mt-3 text-lg opacity-80">{he.closedShabbat}</p>
      </div>
    </main>
  );
}
