/** מצב מעבדה (advisor-design 12.1) – פעיל רק בפיתוח עם ?lab. בייצור הערכים נשארים ריקים. */
export const lab: { world: string | null } = { world: null };

/** כותרות לשרת: איזה עולם ומה השעה בו */
export const labHeaders = (): Record<string, string> => (lab.world ? { "x-lab-world": lab.world, "x-lab-clock": new Date().toISOString() } : {});

/** מאיפה נטענים הקבצים הסטטיים */
export const dataBase = (): string => (lab.world ? `/lab-data/${lab.world}/v1/` : `${import.meta.env.BASE_URL}data/v1/`);
