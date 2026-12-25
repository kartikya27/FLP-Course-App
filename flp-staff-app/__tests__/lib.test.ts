import type { AttendanceSettings } from '../src/api/types';
import { canAccess } from '../src/lib/access';
import { addDays, addMonths, clock } from '../src/lib/dates';
import { fromForm, toForm } from '../src/lib/settings-form';

const settings: AttendanceSettings = {
  is_enabled: true,
  offices: [{ name: 'Office', latitude: 28.6139, longitude: 77.209, radius: 100 }],
  networks: [{ name: 'Wi-Fi', address: '103.1.2.3' }],
  shift_start: '09:00:00',
  shift_end: '18:00',
  grace_minutes: 10,
  half_day_after: '12:00',
  weekly_off: ['Sunday'],
  holidays: [{ date: '2026-11-08', name: 'Diwali' }],
  alert_phones: ['919876500099'],
  reminder_enabled: true,
  reminder_interval: 15,
  reminder_stop_after: 120,
  payroll_from_attendance: true,
  paid_leave_days: null,
  current_network: null,
};

test('settings go through the form unchanged', () => {
  expect({ ...fromForm(toForm(settings)), current_network: null }).toEqual({ ...settings, shift_start: '09:00' });
});

test('the form says which number is missing, and leaves out empty phone numbers', () => {
  const form = toForm(settings);
  expect(() => fromForm({ ...form, offices: [{ ...form.offices[0], latitude: ' ' }] })).toThrow('Latitude');
  expect(() => fromForm({ ...form, grace_minutes: 'ten' })).toThrow('Late after');
  expect(fromForm({ ...form, alert_phones: ['', ' 98765 '], paid_leave_days: '2' })).toMatchObject({
    alert_phones: ['98765'],
    paid_leave_days: 2,
  });
});

test('dates and times', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(addMonths('2027-01', -1)).toBe('2026-12');
  expect([clock('00:05'), clock('12:30'), clock('18:00')]).toEqual(['12:05 am', '12:30 pm', '6:00 pm']);
});

test('the longest access rule wins', () => {
  const rules = { '*': 'rw', institutes: '' };
  expect(canAccess(rules, 'attendance-settings', true)).toBe(true);
  expect(canAccess(rules, 'institutes/3')).toBe(false);
  expect(canAccess({ me: 'rw' }, 'staff-check-ins')).toBe(false);
});
