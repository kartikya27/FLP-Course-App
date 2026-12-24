import type { AttendanceSettings } from '../api/types';

/** The attendance settings while they are edited: numbers are text, as they are typed. */
export interface SettingsForm {
  is_enabled: boolean;
  offices: { name: string; latitude: string; longitude: string; radius: string }[];
  networks: { name: string; address: string }[];
  shift_start: string;
  shift_end: string;
  grace_minutes: string;
  half_day_after: string;
  weekly_off: string[];
  holidays: { date: string; name: string }[];
  alert_phones: string[];
  reminder_enabled: boolean;
  reminder_interval: string;
  reminder_stop_after: string;
  payroll_from_attendance: boolean;
  paid_leave_days: string;
}

const time = (value: string) => value.slice(0, 5);

export function toForm(s: AttendanceSettings): SettingsForm {
  return {
    is_enabled: s.is_enabled,
    offices: s.offices.map(o => ({
      name: o.name,
      latitude: String(o.latitude),
      longitude: String(o.longitude),
      radius: String(o.radius),
    })),
    networks: s.networks,
    shift_start: time(s.shift_start),
    shift_end: time(s.shift_end),
    grace_minutes: String(s.grace_minutes),
    half_day_after: time(s.half_day_after),
    weekly_off: s.weekly_off,
    holidays: s.holidays,
    alert_phones: s.alert_phones,
    reminder_enabled: s.reminder_enabled,
    reminder_interval: String(s.reminder_interval),
    reminder_stop_after: String(s.reminder_stop_after),
    payroll_from_attendance: s.payroll_from_attendance,
    paid_leave_days: s.paid_leave_days === null ? '' : String(s.paid_leave_days),
  };
}

/** What the API gets. Throws an Error that says what to correct; the API checks everything else. */
export function fromForm(f: SettingsForm) {
  const number = (text: string, field: string) => {
    const value = Number(text.trim().replace(',', '.'));
    if (text.trim() === '' || Number.isNaN(value)) throw new Error(`Enter a number for "${field}".`);
    return value;
  };

  return {
    ...f,
    offices: f.offices.map(o => ({
      name: o.name.trim(),
      latitude: number(o.latitude, 'Latitude'),
      longitude: number(o.longitude, 'Longitude'),
      radius: number(o.radius, 'Within (metres)'),
    })),
    networks: f.networks.map(n => ({ name: n.name.trim(), address: n.address.trim() })),
    alert_phones: f.alert_phones.map(phone => phone.trim()).filter(Boolean),
    grace_minutes: number(f.grace_minutes, 'Late after (minutes)'),
    reminder_interval: number(f.reminder_interval, 'Every (minutes)'),
    reminder_stop_after: number(f.reminder_stop_after, 'Stop after (minutes)'),
    paid_leave_days: f.paid_leave_days.trim() === '' ? null : number(f.paid_leave_days, 'Paid leave per month (days)'),
  };
}
