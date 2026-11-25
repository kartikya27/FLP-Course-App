const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 330 * 60 * 1000;
export const MAX_SESSIONS = 60;

// Start times for a batch's sessions: the first one alone, or `count` sessions on the chosen weekdays
// (0 = Sunday, in India time) at the first session's time of day. IST has no daylight saving, so
// stepping a whole day keeps the same clock time.
export function sessionStarts(first: Date, repeat?: { weekdays: number[]; count: number }): Date[] {
  if (!repeat) return [first];
  const days = new Set(repeat.weekdays);
  const starts: Date[] = [];
  for (let day = 0; starts.length < repeat.count && day < 7 * 60; day++) {
    const at = new Date(first.getTime() + day * DAY_MS);
    if (days.has(new Date(at.getTime() + IST_OFFSET_MS).getUTCDay())) starts.push(at);
  }
  return starts;
}
