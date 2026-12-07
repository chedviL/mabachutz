/** כל הספים של סעיף 10 במקום אחד (10.5: "הספים ניתנים לכיוונון בקובץ הגדרות אחד") */
export const T = {
  /** 10.4 – רמת לבוש לפי המורגשת המינימלית בטווח: הרמה הראשונה שהמורגשת >= הסף שלה */
  clothing: [
    { level: "summer", minFeel: 24 },
    { level: "thin-layer", minFeel: 19 },
    { level: "sweater", minFeel: 15 },
    { level: "light-coat", minFeel: 10 },
    { level: "warm-coat", minFeel: 4 },
    { level: "warm-coat-plus", minFeel: -Infinity },
  ],
  coldShift: { sensitive: 2, normal: 0, warm: -2 },
  kidsShift: 1,
  umbrellaProb: 40,
  sunHatUv: 6,
  layersSpread: 6,
  /** 10.2 */
  feelGap: 3,
  /** 10.3 */
  vsYesterday: { same: 1.5, big: 4 },
  /** 10.6 */
  rainHorizonHours: 12,
  rainProbForNext: 40,
  rainMm: 0.1,
  /** 10.7 */
  trendDelta: 4,
  trendDays: 3,
  /** 10.5 */
  walk: { maxRainProb: 30, minFeel: 12, maxFeel: 26, maxWind: 30 },
  laundry: { hours: 6, maxRh: 75, maxRainProb: 30 },
  sitOutside: { minFeel: 18, maxFeel: 28, maxWind: 20, maxRainProb: 30 },
} as const;
