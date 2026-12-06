# פרומפט להכנת הדמיות מסכים – "מה בחוץ?"

> להעתקה ל-LLM שמייצר תמונות. מבוסס על האפיון בגרסה 3.4. תמונות בלבד – בלי קוד.

```
You are a world-class product designer (UI/UX + visual design). Create high-fidelity
screen mockup IMAGES (not code) for a Hebrew weather product called "מה בחוץ?"
("What's outside?"). Produce each screen as a separate, polished image, like a
Dribbble/Behance case study of a shipped product.

## The product in one line
A living 3D map of Israel and a smart weather advisor that are ONE interface.
You can simply type or speak a question ("מה ללבוש מחר בבוקר?") the moment you
enter — no need to pick anything. Pick a place on the map and an elegant info
panel opens, with the advisor inside it, already aware of the place and time.
Ask the advisor something and the map reacts: flies to the place, changes the
time, switches the weather layer. Focus: everyday life (what to wear, umbrella,
when to walk, laundry, Shabbat forecast) — not a dashboard for meteorologists.

## Non-negotiable rules
- ALL interface text in Hebrew, full RTL layout (mirrored: panel on the RIGHT,
  reading right-to-left, back arrows point right). Numbers stay LTR inside text.
- Gender-neutral plural Hebrew ("שאלו", "בחרו", "לחצו").
- NO photos of people, NO faces, NO ads, NO third-party logos, NO social widgets.
- Simple for a first-time user, rich for an explorer: the question bar is always
  the most obvious thing on screen; richness waits for whoever looks for it.
- Never the word "בטוח" (safe) in advice. No green for risk levels.
- Every number shows a source + update time in small text ("תחזית · עודכן 14:20").

## Visual direction
- Modern, elegant, calm, premium — think Apple Weather × a beautiful 3D globe
  app, but warmer and simpler. NOT a crowded dashboard, NOT an old forecast site,
  NOT a generic chat UI.
- THE STAR: a stunning 3D map of Israel — real terrain relief (mountains, the
  Jordan valley, the Dead Sea, the Ramon crater), tilted camera, soft lighting,
  muted elegant base map with few Hebrew place names, so weather layers pop:
  translucent rain clouds, soft temperature heat-map, flowing wind particles.
- Atmosphere follows weather + time of day (whole UI tint changes):
  clear morning = soft sky blue; noon = bright crisp; rain = deep grey-blue;
  dust = warm sand haze; heat wave = orange-sand; evening = violet-blue;
  night = deep navy with a dark map.
- Panels: frosted glass floating over the map, 20px corners, soft shadows,
  generous spacing, no heavy borders.
- Typography: high-quality Hebrew sans (Rubik for headlines and numbers,
  Assistant for body). Current temperature HUGE (64–80px). Clear hierarchy:
  number → one human sentence → one recommendation → details.
- Icons: one consistent minimal set (~16), incl. dust, heat, east wind, fog.
- Advisor character: a tiny, elegant, subtle mark derived from a soft "V"
  (like a little drop/cloud), 28–40px. Weather moods: thin scarf in cold, tiny
  umbrella in rain, sunglasses in heat. Cute but NEVER childish — a serious adult
  must not feel the site is "for kids". It's a signature, not a mascot.
- Logo placeholder: wordmark "מה בחוץ?" with a stylized V (keep it simple).
- Accessible contrast (AA), touch targets ≥44px.

## Screens to produce (each a separate image)
Desktop = 1440×900. Mobile = 390×844 (iPhone-like frame).

1. DESKTOP – ENTRY (first visit). Full-screen 3D map of Israel, gentle rain layer
   flowing in the north. Centered frosted "advisor bar" (max 640px wide):
   advisor mark + warm opening line "קר היום. רוצים לדעת מה ללבוש?", a large
   input "שאלו כל דבר על מזג האוויר...", microphone icon, send arrow, and 3
   suggestion chips: "מה ללבוש היום?" · "יהיה גשם?" · "מה בשבת?". Small hint below:
   "או לחצו על מקום במפה". Top bar: logo, layers button, menu.

2. DESKTOP – PLACE SELECTED. Right-side panel (420px) over the map, pin on
   "גבעת שאול, ירושלים". Panel content top→bottom: place name + "עודכן 14:20" +
   star (save); huge "11°", "מורגש 8°", cloud icon; human sentence
   "קר ומעונן. גשם קל אפשרי אחה״צ."; highlighted recommendation card
   "מעיל לבוקר, אפשר להוריד ב-12"; "לעומת אתמול: קר ב-4°"; day parts
   (בוקר / צהריים / אחה״צ / ערב) + scrollable hourly strip; "הגשם הבא: 14:00–16:00";
   week summary sentence + 7 day rows; advisor bar docked at the panel bottom
   with a small context chip "📍 גבעת שאול · עכשיו". Bottom of screen: elegant
   timeline "אתמול ← עכשיו → שבוע" with play button.

3. DESKTOP – CONVERSATION, MAP REACTING. User asked "איפה נעים יותר מחר, בירושלים
   או בבית שמש?". Map zoomed out showing two numbered pins (Jerusalem, Beit
   Shemesh), temperature layer on. Panel expanded (560px) with the conversation:
   user bubble, advisor answer = bold headline "בבית שמש נעים יותר מחר.",
   a small comparison table (temp, feels-like, rain, wind), one-line reason,
   source line, 2 follow-up chips. Timeline marker jumped to "מחר 12:00" with a
   top strip "מציגים: מחר 12:00 · חזרה לעכשיו".

4. DESKTOP – EXPLORATION. Panel collapsed to a slim strip; map large, wind
   particles flowing over 3D terrain at dusk (violet-blue mood), layer switcher
   open (גשם / טמפרטורה / עננים / רוח / אבק), timeline being dragged.

5. MOBILE – ENTRY. Map on top, advisor bar at the bottom near the thumb with
   suggestion chips and mic.

6. MOBILE – BOTTOM SHEET, 3 heights in one image side by side:
   peek (place, 11°, sentence, question field), half (full place panel),
   full (conversation with a small hourly chart inside the answer; map visible
   as a strip on top). Question field always visible at the bottom.

7. MOBILE – SHABBAT CARD (Friday morning). First card in the panel:
   "שבת שלום · כניסה 16:12 · יציאה 17:27", Friday night / Shabbat morning /
   noon / motzaei Shabbat, clothing tip, small note
   "האתר לא יעדכן בשבת. לפני יציאה – בדקו אזהרות רשמיות מראש."

8. MOBILE – SITE CLOSED ON SHABBAT. Calm, beautiful full screen:
   "האתר אינו פעיל בשבת ובחג. שבת שלום." — soft evening atmosphere, no map
   interaction, no buttons.

9. DESKTOP – EMAIL SIGNUP CARD. Small non-blocking floating card in the lower
   corner (no dark overlay, site still usable behind it): advisor mark,
   "רוצים לקבל את התחזית לירושלים לקראת כל שבת, ישר למייל?", optional first-name
   field, email field, 3 checkboxes (שבועי / לקראת שבת / רק כשמשהו משתנה),
   buttons "הצטרפות" and "לא עכשיו".

10. EMAIL ITSELF (mobile email client view, 390 wide). Subject
    "שבוע טוב רות – שבוע חורפי שמתחמם לקראת שבת". Greeting "שבוע טוב רות,",
    one summary sentence, a practical tip, 7 compact day cards, button
    "לשאול את היועץ", source + update time, "ניהול העדפות · ביטול בלחיצה" footer.

11. DESKTOP – RAINY DAY ATMOSPHERE. Same as screen 2 but the whole UI in
    deep grey-blue rain mood, rain layer animated over the map, an official
    warning strip at the top (amber, with source "השירות המטאורולוגי").

12. MOBILE – SIMPLE MODE (for older users). Text ×1.5, only 3 big cards,
    a "הקרא לי" button, 2D calm map, no animations.

## Output
- One image per screen, labeled with its number and name.
- Consistent design system across all screens (same colors, type, components).
- Realistic, believable sample data for Israel in December (cool, some rain).
- If Hebrew text rendering is imperfect, keep the layout and hierarchy exact and
  use short Hebrew strings; never replace Hebrew with English in the UI.
```
