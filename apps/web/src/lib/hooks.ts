import { useEffect, useState, useSyncExternalStore } from "react";

export function useMedia(q: string): boolean {
  return useSyncExternalStore(
    (cb) => { const m = matchMedia(q); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => matchMedia(q).matches,
  );
}
export const useMobile = () => useMedia("(max-width: 767px)");
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** שעון שמתעדכן כל דקה */
export function useNow(ms = 60_000): number {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}
