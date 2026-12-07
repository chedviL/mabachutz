/**
 * שומר שבת וחג ל-CI (spec 13): מדפיס closed=true/false ל-GITHUB_OUTPUT.
 * בשבת ובחג – לא בונים נתונים ולא מפרסמים (גם לא דחיפת קוד).
 */
import { appendFileSync } from "node:fs";
import { closedWindows, isClosed } from "@mabachutz/core";

const now = new Date();
const win = closedWindows(new Date(now.getTime() - 2 * 86400_000), new Date(now.getTime() + 3 * 86400_000));
// מרווח ביטחון: לא מתחילים פרסום בשעה שלפני כניסת שבת/חג
const closed = !!(isClosed(now, win) || isClosed(new Date(now.getTime() + 60 * 60_000), win));
console.log(closed ? "שבת/חג – לא מפרסמים." : "פתוח – ממשיכים.");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `closed=${closed}\n`);
