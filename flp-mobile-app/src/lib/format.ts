// Display formatting. Times are shown in IST (UTC+5:30, no daylight saving), computed by hand so
// they don't depend on the device's time zone or Intl support.

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type DateInput = string | Date;
const toDate = (value: DateInput) => (typeof value === 'string' ? new Date(value) : value);
const ist = (value: DateInput) => new Date(toDate(value).getTime() + IST_OFFSET_MS);
const istDayKey = (value: DateInput) => ist(value).toISOString().slice(0, 10);

// Indian digit grouping: 12,34,56,789.
function groupIndian(whole: number): string {
  const digits = String(whole);
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3;
}

export function formatPrice(paise: number): string {
  if (paise === 0) return 'Free';
  const whole = Math.floor(paise / 100);
  const fraction = paise % 100;
  return `₹${groupIndian(whole)}${fraction ? `.${String(fraction).padStart(2, '0')}` : ''}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds) return '';
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function formatIstTime(value: DateInput): string {
  const d = ist(value);
  const hours = d.getUTCHours();
  const minutes = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

export function formatIstDate(value: DateInput): string {
  const d = ist(value);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function formatIstDateTime(value: DateInput): string {
  return `${formatIstDate(value)} · ${formatIstTime(value)}`;
}

// "Today, 7:30 PM", "Tomorrow, 7:30 PM", or the full date, by the IST calendar.
export function formatWhen(value: DateInput, now: Date = new Date()): string {
  const day = istDayKey(value);
  if (day === istDayKey(now)) return `Today, ${formatIstTime(value)}`;
  if (day === istDayKey(new Date(now.getTime() + 24 * 60 * 60 * 1000))) {
    return `Tomorrow, ${formatIstTime(value)}`;
  }
  return formatIstDateTime(value);
}

// "in 25 min", "in 2 h 5 min", "in 3 days"; null once it has started.
export function startsIn(value: DateInput, now: Date = new Date()): string | null {
  const minutes = Math.round((toDate(value).getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return null;
  if (minutes < 60) return `in ${minutes} min`;
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `in ${h} h${m ? ` ${m} min` : ''}`;
  }
  const days = Math.round(minutes / (24 * 60));
  return `in ${days} ${days === 1 ? 'day' : 'days'}`;
}

export function timeAgo(value: DateInput, now: Date = new Date()): string {
  const seconds = (now.getTime() - toDate(value).getTime()) / 1000;
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)} d ago`;
  const d = ist(value);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function firstName(fullName: string | null | undefined): string {
  return fullName?.trim().split(/\s+/)[0] || 'there';
}

export function initials(fullName: string | null | undefined): string {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]![0]!;
  const last = parts.length > 1 ? parts[parts.length - 1]![0]! : '';
  return `${first}${last}`.toUpperCase();
}

// "+919876543210" → "+91 98765 43210".
export function formatPhone(phone: string | null | undefined): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone ?? '');
  return m ? `+91 ${m[1]} ${m[2]}` : phone ?? '';
}

// "26 Nov 2026", by the IST calendar.
export function formatIstFullDate(value: DateInput): string {
  const d = ist(value);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

// A heading for a day in a list: "Today", "Tomorrow", "Yesterday", or "Thu, 26 Nov".
export function dayLabel(value: DateInput, now: Date = new Date()): string {
  const day = istDayKey(value);
  const offset = (days: number) => istDayKey(new Date(now.getTime() + days * 24 * 60 * 60 * 1000));
  if (day === offset(0)) return 'Today';
  if (day === offset(1)) return 'Tomorrow';
  if (day === offset(-1)) return 'Yesterday';
  return formatIstDate(value);
}

// "1 lesson", "4 lessons".
export function plural(count: number, word: string, many = `${word}s`): string {
  return `${count} ${count === 1 ? word : many}`;
}
