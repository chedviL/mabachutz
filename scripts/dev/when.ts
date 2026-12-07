import { parseWhen } from "../../packages/advisor/src/when.js";
const now = new Date("2026-12-08T07:00:00Z");
for (const q of ["יש לי אירוע בחצר בחמישי", "ביום חמישי", "בשבת בבוקר", "עד הערב", "מחר"]) console.log(q, JSON.stringify(parseWhen(q, now, null)));
