const NIQQUD = /[֑-ׇ]/g;
const FINALS: Record<string, string> = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };

/** נרמול עברית להשוואה: בלי ניקוד, גרשיים, מקפים ואותיות סופיות */
export function norm(s: string): string {
  return s
    .replace(NIQQUD, "")
    .replace(/[״"׳'`]/g, "")
    .replace(/[-–־_,.!?;:()]/g, " ")
    .replace(/[ךםןףץ]/g, (c) => FINALS[c] ?? c)
    .replace(/\s+/g, " ")
    .trim();
}

export const PREFIXES = ["", "ב", "ל", "מ", "ו", "ה", "וב", "ול", "ומ", "של", "שב", "מה", "בה", "לה"];

export function hasWord(q: string, words: string[]): boolean {
  const toks = q.split(" ");
  return words.some((w) => {
    const ww = norm(w);
    if (ww.includes(" ")) return q.includes(ww);
    return toks.some((t) => PREFIXES.some((p) => t === p + ww));
  });
}
