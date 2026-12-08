/** חוזי שירות המיילים – משותפים לאתר, לשרת ולמתזמן. */
import { z } from "zod";
import { MAIL_CONFIG } from "./config.js";

export const MailKind = z.enum(["daily", "weekly", "shabbat", "chag", "changes", "special"]);
export type MailKind = z.infer<typeof MailKind>;
/** כל סוגי המיילים, כולל מערכתיים */
export type AnyMailKind = MailKind | "verify" | "welcome" | "manage" | "alert";

export const MailPlace = z.object({
  /** מזהה מ-places.json, אם זה ישוב מוכר */
  id: z.string().max(60).optional(),
  name: z.string().min(1).max(60),
  /** תא הרשת – לא קואורדינטה מדויקת (12א.8) */
  cell: z.string().regex(/^c_\d+_\d+$/),
});
export type MailPlace = z.infer<typeof MailPlace>;

export const MailProfile = z.object({
  cold: z.enum(["sensitive", "normal", "warm"]).optional(),
  kids: z.boolean().optional(),
  activities: z.array(z.enum(["walk", "laundry", "sit-outside"])).max(3).optional(),
});
export type MailProfile = z.infer<typeof MailProfile>;

export const MailPrefs = z.object({
  types: z.object({
    daily: z.boolean(), weekly: z.boolean(), shabbat: z.boolean(), chag: z.boolean(), changes: z.boolean(), special: z.boolean(),
  }),
  dailyHour: z.number().int().refine((h) => (MAIL_CONFIG.dailyHours as readonly number[]).includes(h)).default(MAIL_CONFIG.defaultDailyHour),
  weeklyWhen: z.enum(["motzash", "sunday"]).default("motzash"),
  shabbatWhen: z.enum(["thu-eve", "fri-morning"]).default("thu-eve"),
  profile: MailProfile.default({}),
});
export type MailPrefs = z.infer<typeof MailPrefs>;

/** ברירות המחדל (12א.2): שבועי, שבת וחג, שינויים ועדכונים מיוחדים – כן; יומי – רק בבחירה מפורשת */
export const DEFAULT_PREFS: MailPrefs = {
  types: { daily: false, weekly: true, shabbat: true, chag: true, changes: true, special: true },
  dailyHour: MAIL_CONFIG.defaultDailyHour,
  weeklyWhen: "motzash",
  shabbatWhen: "thu-eve",
  profile: {},
};

/** בקשת הצטרפות מהאתר */
export const SubscribeRequest = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  name: z.string().trim().max(30).optional(),
  places: z.array(MailPlace).min(1).max(MAIL_CONFIG.maxPlaces),
  prefs: MailPrefs,
  /** הסכמה מפורשת – חובה */
  consent: z.literal(true),
  /** מלכודת לבוטים – חייב להישאר ריק */
  website: z.string().max(0).optional(),
  /** כמה זמן הטופס היה פתוח (מ"ש) */
  fillMs: z.number().int().min(0).max(86_400_000).optional(),
});
export type SubscribeRequest = z.infer<typeof SubscribeRequest>;

/** עדכון העדפות מדף הניהול (עם אסימון חתום) */
export const PrefsUpdate = z.object({
  token: z.string().min(10).max(400),
  name: z.string().trim().max(30).optional(),
  places: z.array(MailPlace).min(1).max(MAIL_CONFIG.maxPlaces),
  prefs: MailPrefs,
});
export type PrefsUpdate = z.infer<typeof PrefsUpdate>;

/** מנוי כפי שהשרת מחזיק אותו אחרי פענוח */
export type Subscriber = {
  id: string;
  email: string;
  name: string | null;
  places: MailPlace[];
  prefs: MailPrefs;
  status: "pending" | "active";
  createdAt: string;
  verifiedAt: string | null;
  /** מוגדל בכל שינוי מהותי – מבטל אסימונים ישנים */
  tokenVersion: number;
  softBounces: number;
};

/** רשומת שליחה – למניעת כפילויות ולתדירות (נמחקת אחרי 30 יום) */
export type SendRecord = {
  subId: string;
  /** "event" = רשומת אירוע (לא מייל) – למניעת שליחה חוזרת של אותו אירוע */
  kind: AnyMailKind | "event";
  /** מפתח היעד: תאריך / שבת / מזהה אירוע. (subId, kind, key) ייחודי */
  key: string;
  at: string;
  status: "sent" | "failed" | "skipped";
  attempts: number;
  /** תקציר הנתונים שנשלחו – כדי לזהות שינוי אחרי מייל שבת (12א.5) */
  basis?: Record<string, number | string | boolean> | undefined;
  providerId?: string | undefined;
  error?: string | undefined;
};

export const ALL_KINDS: MailKind[] = ["daily", "weekly", "shabbat", "chag", "changes", "special"];
