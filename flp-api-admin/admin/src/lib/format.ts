// Display helpers. Times are shown and entered in IST (UTC+5:30, no daylight saving).

const IST_OFFSET_MS = 330 * 60 * 1000
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function groupIndian(whole: number): string {
  const digits = String(whole)
  const last3 = digits.slice(-3)
  const rest = digits.slice(0, -3)
  return rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3
}

export function formatPrice(paise: number): string {
  if (paise === 0) return 'Free'
  const fraction = paise % 100
  return `₹${groupIndian(Math.floor(paise / 100))}${fraction ? `.${String(fraction).padStart(2, '0')}` : ''}`
}

// "₹1,23,456" without the "Free" wording, for totals.
export function formatAmount(paise: number): string {
  return paise === 0 ? '₹0' : formatPrice(paise)
}

const ist = (value: string | Date) => new Date(new Date(value).getTime() + IST_OFFSET_MS)

export function formatIstDateTime(value: string | Date): string {
  const d = ist(value)
  const h = d.getUTCHours()
  const m = String(d.getUTCMinutes()).padStart(2, '0')
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`
}

export function formatIstDate(value: string | Date): string {
  const d = ist(value)
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

// Value for <input type="datetime-local">, in IST.
export function toIstInput(value: string | Date): string {
  return ist(value).toISOString().slice(0, 16)
}

// "2026-10-29T19:30" typed in IST → ISO instant; null if not a valid date-time.
export function fromIstInput(text: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text)
  if (!m) return null
  const utc = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!) - IST_OFFSET_MS
  return Number.isNaN(utc) ? null : new Date(utc).toISOString()
}

// "1,999.50" → 199950; null when empty, negative or not a number.
export function rupeesToPaise(text: string): number | null {
  const cleaned = text.replace(/[,\s₹]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  return Math.round(Number(cleaned) * 100)
}

export function paiseToRupees(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return ''
  return paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100)
}

// "+919876543210" → "+91 98765 43210".
export function formatPhone(phone: string | null | undefined): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone ?? '')
  return m ? `+91 ${m[1]} ${m[2]}` : (phone ?? '')
}

// "7:30 PM" in IST.
export function formatIstTime(value: string | Date): string {
  const d = ist(value)
  const h = d.getUTCHours()
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

// "Today", "Tomorrow" or "Mon 2 Dec" for a moment, by the IST calendar.
export function formatIstDay(value: string | Date, now: Date = new Date()): string {
  const day = (d: string | Date) => ist(d).toISOString().slice(0, 10)
  const today = day(now)
  const target = day(value)
  if (target === today) return 'Today'
  if (target === day(new Date(now.getTime() + 24 * 60 * 60 * 1000))) return 'Tomorrow'
  const d = ist(value)
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]
  return `${weekday} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}
