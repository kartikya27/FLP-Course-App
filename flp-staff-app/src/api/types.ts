export interface Me {
  id: number;
  name: string;
  email: string;
  role: string;
  must_change_password: boolean;
  institute: { id: number; name: string; type: string } | null;
  marks_attendance: boolean;
  access: Record<string, string>;
}

export type DayStatus = 'P' | 'LP' | 'HP' | 'A' | 'L' | 'H' | 'S';
export type Verification = 'pending' | 'verified' | 'rejected';

export interface MyDay {
  date: string;
  status: DayStatus;
  check_in_at: string | null;
  check_out_at: string | null;
  place: string | null;
  verification: Verification | null;
}

export interface MyAttendance {
  is_enabled: boolean;
  date: string;
  is_day_off: boolean;
  shift: { start: string; end: string };
  offices: string[];
  networks: string[];
  today: MyDay | null;
  records: MyDay[];
}

export interface CheckIn {
  id: number;
  status: DayStatus;
  check_in_via: 'network' | 'location' | null;
  check_in_place: string | null;
  check_in_distance: number | null;
  check_in_accuracy: number | null;
  check_in_latitude: number | null;
  check_in_longitude: number | null;
  verification: Verification | null;
  check_in_at: string | null;
  check_out_at: string | null;
}

export interface CheckInDay {
  date: string;
  is_day_off: boolean;
  is_enabled: boolean;
  staff: {
    user_id: number;
    name: string;
    designation: string | null;
    phone: string | null;
    attendance: CheckIn | null;
  }[];
}

export interface AttendanceSettings {
  is_enabled: boolean;
  offices: { name: string; latitude: number; longitude: number; radius: number }[];
  networks: { name: string; address: string }[];
  shift_start: string;
  shift_end: string;
  grace_minutes: number;
  half_day_after: string;
  weekly_off: string[];
  holidays: { date: string; name: string }[];
  alert_phones: string[];
  reminder_enabled: boolean;
  reminder_interval: number;
  reminder_stop_after: number;
  payroll_from_attendance: boolean;
  paid_leave_days: number | null;
  current_network: string | null;
}

export interface Channel {
  provider: string;
  is_active: boolean;
  config: Record<string, string | number | null>;
}

export interface Channels {
  email: Channel | null;
  whatsapp: Channel | null;
  platform_email: boolean;
  institute_name: string;
  my_email: string;
}

export interface Profile {
  name: string;
  email: string;
  phone: string | null;
  address: string | null;
  designation: string | null;
  department: string | null;
  joining_date: string | null;
  role: string;
}
