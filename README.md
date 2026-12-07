# מה בחוץ? – אתר מזג אוויר חכם לישראל

- האפיון המאושר: `docs/spec.md`
- הארכיטקטורה הטכנית: `docs/architecture.md`
- הכללים ל-Claude Code: `CLAUDE.md`
- מפתחות: להעתיק את `.env.example` ל-`.env` ולמלא (לא נכנס ל-git).

מבנה (npm workspaces, TypeScript):
`apps/web` (React PWA) · `apps/api` (Hono – שרת היועץ) · `packages/core` (חוזים וחישובים משותפים) · `packages/advisor` (היועץ) · `data/pipeline` (הכנת נתונים) · `data/tiles` (אריחי מפה) · `tests/`.
