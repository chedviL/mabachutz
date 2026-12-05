# מה בחוץ? – אתר מזג אוויר חכם לישראל

- **שם:** "מה בחוץ?" · כתובת: `mabachutz.web.app` · לוגו עם V בעיצוב (עוד לא עוצב – אל תעצב בלי בקשה).

## לפני כל משימה
- **האפיון המאושר:** `docs/spec.md` – מקור האמת היחיד. קרא את הסעיפים הרלוונטיים לפני כל משימה.
- סדר העבודה לפי שלבי הפיתוח בסעיף 12 באפיון. לא לקפוץ לשלב הבא לפני ש"גמור" של השלב הנוכחי מתקיים.

## איך לעבוד – בלי לשאול על כל דבר
- **החלט לבד** בכל החלטה טכנית או עיצובית שהאפיון לא מכריע בה: בחר את האפשרות הסבירה, כתוב אותה בשורה אחת בסיכום, והמשך.
- **אל תשאל** שאלות אישור כמו "להמשיך?", "לבחור X או Y?" – פשוט עשה, ובסוף דווח מה נעשה.
- **עצור ושאל רק** כשצריך: מפתח / סיסמה / טוקן, תשלום כלשהו, מחיקת קבצים שלא אתה יצרת, פרסום לאינטרנט (deploy), או סתירה אמיתית באפיון.
- בסוף כל משימה: סיכום קצר בעברית – מה נעשה, מה נבדק, מה לא עובד עדיין.
- עדכן את `docs/spec.md` אם התקבלה החלטה שמשנה את האפיון.

## כללים שאסור לשבור
1. **עברית ומימין לשמאל** בכל הממשק. לשון רבים ניטרלית ("שאלו", "סמנו"). כל הטקסטים בקובץ טקסטים אחד.
2. **נטפרי:** כל קובץ שהדפדפן טוען מגיע מהדומיינים שלנו – בלי CDN חיצוני, בלי Google Fonts, בלי אריחי מפה של ספקים חיצוניים. רכיב שנחסם נכשל בשקט.
3. **שבת וחג:** האתר מציג מסך סגור, לא נשלחות התראות, העדכונים בשרת מושהים (סעיף 6.11).
4. **0 ₪:** רק שירותים במסלול חינמי (Firebase Hosting, Cloud Run, Firestore, Gemini חינמי, Cloudflare R2). אין להוסיף שירות בתשלום.
5. **"סטטי קודם":** פתיחת האתר לא קוראת לשרת ולא ל-AI. נתונים משותפים מחושבים מראש ומוגשים כקבצים.
6. **בטיחות ה-AI:** כל מספר מגיע מכלי נתונים; לעולם לא "בטוח"; אין צבע ירוק לסיכון נחלים; אזהרה רשמית מוצגת כלשונה ובראש.
7. **פרטיות:** ל-Gemini נשלחים רק נתוני מזג אוויר, שם מקום והשאלה. אין מעקב, אין חשבונות משתמש.
8. **סודות:** מפתחות רק בקובצי `.env` / Secret Manager, אף פעם לא בקוד ולא ב-git.

## טכנולוגיה
- צד לקוח: Angular + MapLibre GL JS, PWA. תיקייה: `web/`
- שרת: ASP.NET Core על Cloud Run. תיקייה: `server/`
- עיבוד נתונים מראש: `data/`
- AI: Gemini Flash (מסלול חינמי) עם Function calling.

## בדיקה
- לפני שאומרים "עובד": הרצת build, בדיקה בדפדפן (טלפון ומחשב), בלי שגיאות בקונסול.
<!-- cloude-code-toolbox:mcp-skills-awareness-begin -->

### MCP & Skills awareness (Claude Code ToolBox)

_Last synced: 2026-12-05T22:22:04.553Z._

- **Full report:** `.claude/cloude-code-toolbox-mcp-skills-awareness.md` in this workspace (auto-overwritten on each scan). Use it as ground truth for configured servers and skill folders.
- **MCP:** For **live tools** in Claude Code, enable the matching server via `/mcp`. Servers are configured in `~/.claude.json` (user) and `.mcp.json` (project).
- **When the user’s task matches a server** (e.g. Confluence work and a **Confluence** / **Atlassian** MCP is listed), **prefer that server id** and plan on tool use—not only file search.
- **Skills:** Folders below contain `SKILL.md`; attach or cite paths in chat when relevant.

#### Workspace MCP

- `c:\Users\AVRAMUVITZ\Desktop\mabachutz\.mcp.json` _(workspace: mabachutz)_ — _file missing_

_No active workspace servers in mcp.json._

#### User MCP

- `C:\Users\AVRAMUVITZ\.claude.json` — _no servers defined_

_No active user-scoped servers in mcp.json._

#### Project skills

_None found (or no workspace open)._

#### User skills

_None found._

<!-- cloude-code-toolbox:mcp-skills-awareness-end -->
