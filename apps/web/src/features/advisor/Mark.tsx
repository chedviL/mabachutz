/** דמות היועץ – סמל זמני בלבד. העיצוב האמיתי (נגזר מה-V) רק לפי בקשה (spec 15.6א) */
export function Mark({ size = 32, thinking = false }: { size?: number; thinking?: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 rounded-full ${thinking ? "breathe" : ""}`}
      style={{ width: size, height: size, background: "radial-gradient(circle at 35% 30%, white, color-mix(in srgb, var(--atm-accent) 55%, white) 45%, var(--atm-accent))", opacity: 0.9 }}
    />
  );
}
