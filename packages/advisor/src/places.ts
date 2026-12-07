import type { Place } from "@mabachutz/core";
import { PREFIXES, norm } from "./hebrew.js";

export type PlaceMatch = { place: Place } | { ambiguous: Place[]; text: string };

/** מוצא שמות ישובים בשאלה. מחזיר את כל ההתאמות (הארוכה קודם), כולל שמות כפולים */
export function findPlaces(question: string, places: Place[]): PlaceMatch[] {
  const toks = norm(question).split(" ");
  const names: { key: string[]; place: Place }[] = [];
  for (const p of places) for (const n of [p.name, ...p.alt]) names.push({ key: norm(n).split(" "), place: p });
  names.sort((a, b) => b.key.join(" ").length - a.key.join(" ").length);

  const used = new Set<number>();
  const found = new Map<string, Place[]>(); // לפי מיקום בשאלה
  for (let i = 0; i < toks.length; i++) {
    if (used.has(i)) continue;
    let best: { len: number; text: string; list: Place[] } | null = null;
    for (const { key, place } of names) {
      if (i + key.length > toks.length) continue;
      const first = toks[i]!;
      if (!PREFIXES.some((pre) => first === pre + key[0])) continue;
      if (!key.slice(1).every((k, j) => toks[i + 1 + j] === k)) continue;
      const text = key.join(" ");
      if (!best || key.length > best.len || (key.length === best.len && text.length > best.text.length)) best = { len: key.length, text, list: [place] };
      else if (key.length === best.len && text === best.text && !best.list.includes(place)) best.list.push(place);
    }
    if (best) {
      for (let k = 0; k < best.len; k++) used.add(i + k);
      found.set(`${i}:${best.text}`, best.list);
    }
  }
  return [...found.entries()].map(([k, list]) => (list.length === 1 ? { place: list[0]! } : { ambiguous: list, text: k.split(":")[1]! }));
}

export function searchPlaces(text: string, places: Place[], limit = 6): Place[] {
  const q = norm(text);
  if (!q) return [];
  const score = (p: Place) => {
    const all = [p.name, ...p.alt].map(norm);
    if (all.some((n) => n === q)) return 0;
    if (all.some((n) => n.startsWith(q))) return 1;
    if (all.some((n) => n.includes(q))) return 2;
    return 9;
  };
  return places.map((p) => ({ p, s: score(p) })).filter((x) => x.s < 9).sort((a, b) => a.s - b.s).slice(0, limit).map((x) => x.p);
}
