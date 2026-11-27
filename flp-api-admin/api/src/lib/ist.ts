// Times in notifications are written in Indian Standard Time, as students read them.
const time = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });
const dateTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

// "7:30 PM"
export const formatIstTime = (d: Date) => time.format(d).toUpperCase();
// "Sat, 29 Nov, 7:30 PM"
export const formatIstDateTime = (d: Date) => dateTime.format(d).replace(/\b(am|pm)\b/, (m) => m.toUpperCase());
