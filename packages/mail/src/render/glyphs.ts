/**
 * "אייקוני" מזג אוויר למייל – בלי תמונות (נחסמות בהרבה תוכנות דואר ובנטפרי) ובלי אימוג'י צבעוני:
 * תו יוניקוד בהצגת טקסט (U+FE0E) בתוך עיגול צבעוני. נראה טוב גם כשהכל חסום.
 */
import type { WeatherCode } from "@mabachutz/core";

const VS = "︎";
export const GLYPH: Record<WeatherCode, { g: string; bg: string; fg: string; word: string }> = {
  clear: { g: `☀${VS}`, bg: "#f7e7bd", fg: "#9a5f14", word: "בהיר" },
  "partly-cloudy": { g: `☀${VS}`, bg: "#eee6cf", fg: "#7d6a43", word: "מעונן חלקית" },
  cloudy: { g: `☁${VS}`, bg: "#dfe3e8", fg: "#4f6274", word: "מעונן" },
  fog: { g: "≋", bg: "#e3e6ea", fg: "#5b6672", word: "ערפל" },
  drizzle: { g: `☂${VS}`, bg: "#dde7f1", fg: "#2a5f8d", word: "טפטוף" },
  "light-rain": { g: `☂${VS}`, bg: "#dde7f1", fg: "#2a5f8d", word: "גשם קל" },
  rain: { g: `☂${VS}`, bg: "#cddcec", fg: "#234f78", word: "גשם" },
  "heavy-rain": { g: `☂${VS}`, bg: "#c0d2e7", fg: "#1d4166", word: "גשם חזק" },
  thunder: { g: "ϟ", bg: "#d3d9e6", fg: "#283fae", word: "סופות רעמים" },
  snow: { g: `❄${VS}`, bg: "#e3eef8", fg: "#2b6aa3", word: "שלג" },
  dust: { g: "≈", bg: "#ecdcc0", fg: "#8a5f27", word: "אובך" },
};

export const HL_ICON: Record<string, { g: string; fg: string }> = {
  rain: { g: `☂${VS}`, fg: "#2a5f8d" },
  warm: { g: `☀${VS}`, fg: "#a94b23" },
  cold: { g: `❄${VS}`, fg: "#2b6aa3" },
  good: { g: "✓", fg: "#3d6b4f" },
  wind: { g: "≋", fg: "#4f6274" },
  dust: { g: "≈", fg: "#8a5f27" },
  info: { g: "•", fg: "#4f545b" },
};

/** לילה בהיר – ירח במקום שמש */
export const MOON = { g: "☾", bg: "#dfe2ee", fg: "#3b4a7a", word: "בהיר" };
