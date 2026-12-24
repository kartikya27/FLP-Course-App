import type { DayStatus, Verification } from '../api/types';
import { colors } from '../ui/theme';

type Look = { label: string; color: string; background: string };

const green = { color: '#15803D', background: colors.successSoft };
const amber = { color: '#B45309', background: colors.accentSoft };
const red = { color: colors.danger, background: colors.dangerSoft };
const blue = { color: colors.primary, background: colors.primarySoft };
const grey = { color: colors.textSecondary, background: '#EEF2F7' };

export const STATUS: Record<DayStatus, Look> = {
  P: { label: 'Present', ...green },
  LP: { label: 'Late', ...amber },
  HP: { label: 'Half day', ...amber },
  A: { label: 'Absent', ...red },
  L: { label: 'Leave', ...blue },
  H: { label: 'Holiday', ...grey },
  S: { label: 'Day off', ...grey },
};

export const VERIFICATION: Record<Verification, Look> = {
  pending: { label: 'Not checked yet', ...grey },
  verified: { label: 'Confirmed', ...green },
  rejected: { label: 'Fake', ...red },
};

export const NOT_MARKED: Look = { label: 'Not marked', ...grey };
