import { z } from "zod";

/** spec 17.1 / 9.9 – סוג הנתון */
export const DataKind = z.enum(["forecast", "observation", "estimate"]);
export type DataKind = z.infer<typeof DataKind>;

export const WeatherCode = z.enum([
  "clear", "partly-cloudy", "cloudy", "fog", "drizzle", "light-rain", "rain", "heavy-rain",
  "thunder", "snow", "dust",
]);
export type WeatherCode = z.infer<typeof WeatherCode>;

export const Source = z.object({ id: z.string(), updated: z.string(), kind: DataKind });
export type Source = z.infer<typeof Source>;

export const ClosedWindow = z.object({
  from: z.string(), to: z.string(), kind: z.enum(["shabbat", "chag"]), name: z.string().optional(),
});
export type ClosedWindow = z.infer<typeof ClosedWindow>;

/** אזהרה רשמית (spec 10.11) – כלשונה, מהשירות המטאורולוגי. הטקסט לא נערך. */
export const Alert = z.object({
  id: z.string(),
  title: z.string(),
  text: z.string(),
  level: z.enum(["yellow", "orange", "red"]).nullable(),
  /** סוף התוקף, אם הופיע בנוסח ("עד 08/12 ב-10"). null = לא ידוע */
  until: z.string().nullable(),
  updated: z.string(),
  source: z.literal("ims"),
  url: z.string(),
});
export type Alert = z.infer<typeof Alert>;

/** spec 17.1 */
export const Meta = z.object({
  run: z.string(),
  sources: z.array(Source),
  grid: z.object({ step: z.number(), bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]) }),
  cells: z.array(z.string()),
  closed: z.array(ClosedWindow),
  alerts: z.array(Alert),
  /** האם מקור האזהרות נקרא בהצלחה בריצה הזו. false ← "אזהרות רשמיות לא זמינות כרגע" (10.11) – לעולם לא שתיקה */
  alertsOk: z.boolean().optional(),
  stale: z.boolean(),
  /** זמני כניסה ויציאה לשבת/חג הקרובים בערים מייצגות (10.10) */
  shabbat: z.array(z.object({ city: z.string(), lat: z.number(), lon: z.number(), in: z.string(), out: z.string() })).optional(),
});
export type Meta = z.infer<typeof Meta>;

export const Hour = z.object({
  at: z.string(), t: z.number(), feel: z.number(), rh: z.number(), rain: z.number(),
  rainProb: z.number(), wind: z.number(), windDir: z.number(), cloud: z.number(), uv: z.number(), code: WeatherCode,
});
export type Hour = z.infer<typeof Hour>;

export const Day = z.object({
  date: z.string(), min: z.number(), max: z.number(), feelMin: z.number(), feelMax: z.number(),
  rainSum: z.number(), rainProb: z.number(), windMax: z.number(), uvMax: z.number(), code: WeatherCode,
});
export type Day = z.infer<typeof Day>;

/** spec 10.4 – שש רמות */
export const ClothingLevel = z.enum(["summer", "thin-layer", "sweater", "light-coat", "warm-coat", "warm-coat-plus"]);
export type ClothingLevel = z.infer<typeof ClothingLevel>;

export const Clothing = z.object({
  level: ClothingLevel, items: z.array(z.enum(["umbrella", "sun-hat", "layers", "kids-layers"])), reason: z.string(),
});
export type Clothing = z.infer<typeof Clothing>;

/** spec 17.2 */
export const Cell = z.object({
  id: z.string(), lat: z.number(), lon: z.number(), elev: z.number(),
  hourly: z.array(Hour),
  daily: z.array(Day),
  yesterday: z.object({ min: z.number(), max: z.number(), rainSum: z.number(), feelMin: z.number(), feelMax: z.number() }).nullable(),
  derived: z.object({
    sentence: z.string(),
    vsYesterday: z.object({ diffMax: z.number(), label: z.string() }).nullable(),
    clothing: Clothing,
    rainNext: z.object({ from: z.string(), to: z.string(), resolution: z.literal("hourly") }).nullable(),
    trends: z.array(z.object({ type: z.enum(["warming", "cooling", "rain-coming"]), date: z.string(), from: z.number(), to: z.number() })).optional(),
    windows: z.record(z.string(), z.array(z.object({ from: z.string(), to: z.string(), why: z.string() }))).optional(),
  }),
});
export type Cell = z.infer<typeof Cell>;

/** scan.json – כל התאים בצעדים של 3 שעות, ל"חיפוש בארץ" (advisor-design 5.2) */
const Rows = z.array(z.array(z.number()));
export const Scan = z.object({ run: z.string(), times: z.array(z.string()), cells: z.array(z.string()), t: Rows, feel: Rows, rainProb: Rows, rain: Rows, wind: Rows });
export type Scan = z.infer<typeof Scan>;

/** מדידה מתחנה (IMS) – obs.json */
export const Observation = z.object({
  id: z.number(), name: z.string(), lat: z.number(), lon: z.number(), at: z.string(),
  t: z.number().nullable(), rh: z.number().nullable(), wind: z.number().nullable(), windDir: z.number().nullable(), rain: z.number().nullable(),
});
export type Observation = z.infer<typeof Observation>;

export const Place = z.object({
  id: z.string(), name: z.string(), alt: z.array(z.string()), lat: z.number(), lon: z.number(),
  kind: z.enum(["city", "town", "village", "neighborhood", "area"]), cell: z.string(),
});
export type Place = z.infer<typeof Place>;

/** spec 9.6 – רשימה סגורה */
export const LayerId = z.enum(["rain", "temperature", "clouds", "wind", "dust"]);
export const MapAction = z.discriminatedUnion("type", [
  z.object({ type: z.literal("fly_to"), place: z.string(), zoom: z.number().min(5).max(14).optional() }),
  z.object({ type: z.literal("fit"), places: z.array(z.string()).max(3).optional(), israel: z.boolean().optional() }),
  z.object({ type: z.literal("set_time"), from: z.string(), to: z.string().optional() }),
  z.object({ type: z.literal("play_time"), from: z.string(), to: z.string() }),
  z.object({ type: z.literal("show_layer"), layer: LayerId }),
  z.object({ type: z.literal("compare"), places: z.array(z.string()).min(2).max(3) }),
  z.object({ type: z.literal("clear") }),
]);
export type MapAction = z.infer<typeof MapAction>;

export const AskContext = z.object({
  place: z.object({ cell: z.string(), name: z.string(), lat: z.number(), lon: z.number() }).nullable(),
  compare: z.array(z.string()).max(3).default([]),
  time: z.object({ from: z.string(), to: z.string().optional() }).nullable(),
  layer: LayerId.nullable(),
});

/** spec 17.3 */
export const AskRequest = z.object({
  q: z.string().min(1).max(300),
  context: AskContext,
  history: z.array(z.object({ role: z.enum(["user", "advisor"]), text: z.string().max(600) })).max(16),
  summary: z.string().max(300).default(""),
  /** גרסת הנתונים שהלקוח מציג (advisor-design 9, א13) */
  run: z.string().optional(),
  profile: z.object({
    kids: z.boolean().optional(), cold: z.enum(["sensitive", "normal", "warm"]).optional(),
  }).default({}),
});
export type AskRequest = z.infer<typeof AskRequest>;

/** spec 17.4 */
export const Block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("headline"), text: z.string() }),
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({ type: z.literal("recommendation"), text: z.string() }),
  z.object({ type: z.literal("clarify"), text: z.string(), options: z.array(z.object({ label: z.string(), value: z.string() })) }),
  z.object({ type: z.literal("hourly_chart"), cell: z.string(), from: z.string(), to: z.string() }),
  z.object({ type: z.literal("sources"), items: z.array(Source) }),
  z.object({ type: z.literal("followups"), items: z.array(z.string()).max(3) }),
  /** השוואה בין מקומות (9.5) – ערכים מחושבים; המסקנה מחושבת בכללים */
  z.object({ type: z.literal("compare_table"), rows: z.array(z.object({
    id: z.string(), name: z.string(), t: z.number(), feel: z.number(), rainProb: z.number(), wind: z.number(),
  })).min(2).max(3), best: z.string().nullable(), at: z.string() }),
  /** כרטיסי ימים (9.5) – נבנים מקובץ התא */
  z.object({ type: z.literal("day_cards"), cell: z.string(), dates: z.array(z.string()).min(1).max(7) }),
  /** אזהרה רשמית כלשונה (9.5, 9.8.5) */
  z.object({ type: z.literal("alert"), title: z.string(), text: z.string(), level: z.enum(["yellow", "orange", "red"]).nullable(), url: z.string() }),
]);
export type Block = z.infer<typeof Block>;

export const AdvisorResponse = z.object({
  blocks: z.array(Block),
  actions: z.array(MapAction),
  intent: z.string(),
  fallback: z.boolean(),
  /** מקום שהיועץ זיהה – הלקוח מעדכן את ההקשר */
  place: z.object({ cell: z.string(), name: z.string(), lat: z.number(), lon: z.number() }).nullable().optional(),
  time: z.object({ from: z.string(), to: z.string().optional() }).optional(),
  closed: z.boolean().optional(),
  /** גרסת הנתונים שעליה נבנתה התשובה – שונה מזו של הלקוח ← הלקוח מרענן */
  run: z.string().optional(),
});
export type AdvisorResponse = z.infer<typeof AdvisorResponse>;

/**
 * גישה לנתונים של ריצה אחת (advisor-design 9, א13). אותו ממשק לנתונים אמיתיים, לעולמות בדיקה ולבדיקות.
 * מוגדר כאן כחוזה משותף: היועץ צורך אותו, ו-node-env מממש אותו מעל הדיסק.
 */
export type StoreV2 = {
  now: Date;
  places: Place[];
  meta: { run: string; sources: Source[]; closed?: ClosedWindow[]; shabbat?: { city: string; lat: number; lon: number; in: string; out: string }[] | undefined };
  getCell(id: string): Promise<Cell | null>;
  /** התא מהריצה הקודמת – ל"מה השתנה" */
  getPrevCell?(id: string): Promise<Cell | null>;
  obs?(): Promise<Observation[]>;
  scan?(): Promise<Scan | null>;
};
