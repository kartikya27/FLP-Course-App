// Days travel as "2026-12-24", months as "2026-12" and times of day as "09:00".

const two = (n: number) => String(n).padStart(2, '0');

export const toDate = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d ?? 1);
};

export const toDay = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

export function addDays(day: string, days: number) {
  const date = toDate(day);
  date.setDate(date.getDate() + days);
  return toDay(date);
}

export function addMonths(month: string, months: number) {
  const date = toDate(month);
  date.setMonth(date.getMonth() + months);
  return toDay(date).slice(0, 7);
}

const show = (options: Intl.DateTimeFormatOptions) => (day: string) => toDate(day).toLocaleDateString('en-IN', options);

export const longDay = show({ weekday: 'long', day: 'numeric', month: 'long' });
export const shortDay = show({ weekday: 'short', day: 'numeric', month: 'short' });
export const fullDay = show({ day: 'numeric', month: 'long', year: 'numeric' });
export const monthName = show({ month: 'long', year: 'numeric' });

/** "09:05" => "9:05 am" */
export function clock(time: string) {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${two(m)} ${h < 12 ? 'am' : 'pm'}`;
}

/** The time of day of a moment, on this phone. */
export function timeOf(moment: string | null) {
  if (!moment) return '—';
  const date = new Date(moment);
  return clock(`${date.getHours()}:${date.getMinutes()}`);
}

export const toTime = (date: Date) => `${two(date.getHours())}:${two(date.getMinutes())}`;
