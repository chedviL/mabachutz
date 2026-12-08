import type { EmailModel } from "../content/model.js";
import { renderHtml } from "./html.js";
import { renderText } from "./text.js";

export { esc, renderHtml } from "./html.js";
export { renderText } from "./text.js";
export { GLYPH } from "./glyphs.js";

export type Rendered = { subject: string; html: string; text: string };

/** נושא בלי שבירות שורה (הגנה מהזרקת כותרות) */
export const cleanSubject = (s: string) => s.replace(/[\r\n]+/g, " ").slice(0, 160);

export function render(m: EmailModel): Rendered {
  return { subject: cleanSubject(m.subject), html: renderHtml(m), text: renderText(m) };
}
