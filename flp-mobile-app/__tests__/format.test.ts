import {
  dayLabel,
  firstName,
  formatDuration,
  formatIstDateTime,
  formatIstFullDate,
  formatIstTime,
  formatPrice,
  formatWhen,
  initials,
  plural,
  startsIn,
  timeAgo,
} from '../src/lib/format';

describe('formatPrice', () => {
  it.each([
    [0, 'Free'],
    [49900, '₹499'],
    [199900, '₹1,999'],
    [49950, '₹499.50'],
    [12345678900, '₹12,34,56,789'],
  ])('%p paise → %p', (paise, expected) => {
    expect(formatPrice(paise)).toBe(expected);
  });
});

describe('formatDuration', () => {
  it.each([
    [600, '10 min'],
    [45, '1 min'],
    [3600, '1 h'],
    [3900, '1 h 5 min'],
    [null, ''],
    [0, ''],
  ])('%p s → %p', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

describe('IST formatting', () => {
  // 14:00 UTC is 19:30 IST on Thursday 29 October 2026.
  const iso = '2026-10-29T14:00:00.000Z';

  it('shows date and time in IST', () => {
    expect(formatIstDateTime(iso)).toBe('Thu, 29 Oct · 7:30 PM');
    expect(formatIstTime(iso)).toBe('7:30 PM');
    expect(formatIstTime('2026-10-28T18:45:00.000Z')).toBe('12:15 AM');
  });

  it('says today and tomorrow by the IST calendar', () => {
    const morningIst = new Date('2026-10-29T03:00:00.000Z'); // 8:30 AM IST, 29 Oct
    const lateNightIst = new Date('2026-10-28T19:00:00.000Z'); // 12:30 AM IST, 29 Oct

    expect(formatWhen(iso, morningIst)).toBe('Today, 7:30 PM');
    expect(formatWhen(iso, lateNightIst)).toBe('Today, 7:30 PM');
    expect(formatWhen(iso, new Date('2026-10-28T03:00:00.000Z'))).toBe('Tomorrow, 7:30 PM');
    expect(formatWhen(iso, new Date('2026-10-20T03:00:00.000Z'))).toBe('Thu, 29 Oct · 7:30 PM');
  });
});

describe('startsIn', () => {
  const now = new Date('2026-10-29T10:00:00.000Z');

  it.each([
    ['2026-10-29T10:25:00.000Z', 'in 25 min'],
    ['2026-10-29T12:05:00.000Z', 'in 2 h 5 min'],
    ['2026-11-01T10:00:00.000Z', 'in 3 days'],
    ['2026-10-29T09:00:00.000Z', null],
  ])('%p → %p', (iso, expected) => {
    expect(startsIn(iso, now)).toBe(expected);
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-10-29T10:00:00.000Z');

  it.each([
    ['2026-10-29T09:59:40.000Z', 'just now'],
    ['2026-10-29T09:35:00.000Z', '25 min ago'],
    ['2026-10-29T07:00:00.000Z', '3 h ago'],
    ['2026-10-27T10:00:00.000Z', '2 d ago'],
    ['2026-10-10T10:00:00.000Z', '10 Oct'],
  ])('%p → %p', (iso, expected) => {
    expect(timeAgo(iso, now)).toBe(expected);
  });
});

describe('names', () => {
  it('takes the first name and initials', () => {
    expect(firstName('Asha Verma')).toBe('Asha');
    expect(firstName(null)).toBe('there');
    expect(initials('Asha Verma')).toBe('AV');
    expect(initials('Ravi')).toBe('R');
    expect(initials(null)).toBe('?');
  });
});

describe('dayLabel', () => {
  const now = new Date('2026-11-26T06:00:00.000Z'); // 11:30 AM IST, Thu 26 Nov

  it('names today, tomorrow and yesterday by the IST calendar', () => {
    expect(dayLabel('2026-11-26T14:00:00.000Z', now)).toBe('Today');
    expect(dayLabel('2026-11-26T19:00:00.000Z', now)).toBe('Tomorrow'); // 12:30 AM IST on the 27th
    expect(dayLabel('2026-11-25T10:00:00.000Z', now)).toBe('Yesterday');
  });

  it('uses the date for other days', () => {
    expect(dayLabel('2026-11-30T10:00:00.000Z', now)).toBe('Mon, 30 Nov');
  });
});

describe('formatIstFullDate and plural', () => {
  it('formats a full date in IST', () => {
    expect(formatIstFullDate('2026-12-31T20:00:00.000Z')).toBe('1 Jan 2027');
  });

  it('pluralises counts', () => {
    expect(plural(1, 'lesson')).toBe('1 lesson');
    expect(plural(4, 'lesson')).toBe('4 lessons');
    expect(plural(2, 'reply', 'replies')).toBe('2 replies');
  });
});
