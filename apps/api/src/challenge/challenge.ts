export const CHALLENGE_DAYS = 100;

/** Verilen saat dilimindeki takvim günü (YYYY-MM-DD). Geçersiz saat diliminde RangeError atar. */
export const localDate = (now: Date, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);

export const addDays = (day: string, count: number) => new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export function summarize(startDate: string, today: string, photoDays: string[]) {
  const done = new Set(photoDays);
  const elapsed = daysBetween(startDate, today) + 1;
  // Bugün henüz yüklenmediyse seri dünden sayılır: gün bitmeden seri kopmuş görünmesin.
  let cursor = done.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (done.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return {
    totalDays: CHALLENGE_DAYS,
    dayNumber: Math.min(elapsed, CHALLENGE_DAYS),
    /** 100. gün geride kaldı: sıradaki fotoğraf yeni challenge başlatır */
    finished: elapsed > CHALLENGE_DAYS,
    completed: done.size,
    streak,
    uploadedToday: done.has(today),
  };
}

/** Kullanıcının yazdığını LIKE kalıbına çevirir; `%` ve `_` harfiyen aranır. */
export function likePattern(query: string, match: 'contains' | 'prefix' = 'contains') {
  const escaped = query.replace(/[\\%_]/g, '\\$&');
  return match === 'prefix' ? `${escaped}%` : `%${escaped}%`;
}
