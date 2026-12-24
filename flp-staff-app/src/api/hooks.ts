import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import type { AttendanceSettings, Channels, CheckInDay, Me, MyAttendance, Profile } from './types';

const get = <T>(path: string) => api<T>('GET', path).then(answer => answer.data);

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => get<Me>('/me') });

export const useMyAttendance = (month: string | null) =>
  useQuery({
    queryKey: ['my-attendance', month],
    queryFn: () => get<MyAttendance>(`/me/attendance${month ? `?month=${month}` : ''}`),
    placeholderData: keepPreviousData,
  });

export const useCheckIns = (date: string | null) =>
  useQuery({
    queryKey: ['check-ins', date],
    queryFn: () => get<CheckInDay>(`/staff-check-ins${date ? `?date=${date}` : ''}`),
    placeholderData: keepPreviousData,
  });

// Edited in a form: a refresh in the background must not replace what somebody is typing.
const form = { staleTime: Infinity, gcTime: 0 };

export const useAttendanceSettings = () =>
  useQuery({
    queryKey: ['attendance-settings'],
    queryFn: () => get<AttendanceSettings>('/attendance-settings'),
    ...form,
  });

export const useChannels = () =>
  useQuery({ queryKey: ['channels'], queryFn: () => get<Channels>('/message-channels'), ...form });

export const useProfile = () =>
  useQuery({ queryKey: ['profile'], queryFn: () => get<Profile>('/me/profile'), ...form });

/** Sends a change, then loads the lists again that show it. */
export function useSend<T = unknown>(method: 'POST' | 'PUT' | 'DELETE', ...changes: string[]) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body?: object }) => api<T>(method, path, body),
    onSuccess: () => {
      changes.forEach(key => client.invalidateQueries({ queryKey: [key] }));
    },
  });
}
