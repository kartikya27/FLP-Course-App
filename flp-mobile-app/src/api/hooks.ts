import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { SUPPORT } from '../config/app';
import { apiFetch, type ProfileDto } from '../lib/api';
import { useSession } from '../state/session';
import type {
  QuizAttempt,
  AttendanceMode,
  ClassAttendance,
  AppConfig,
  Batch,
  BatchDetail,
  BatchMessage,
  LiveClassDetail,
  Category,
  CourseDetail,
  CoursePage,
  CreateOrderResult,
  DoubtDetail,
  DoubtItem,
  DoubtReply,
  JoinInfo,
  LessonDetail,
  LiveClass,
  MyCourse,
  Order,
  Playback,
  VerifyResult,
} from './types';

export const queryKeys = {
  categories: ['categories'] as const,
  courses: (filters: { category?: string; search?: string }) => ['courses', filters] as const,
  course: (slug: string) => ['course', slug] as const,
  myCourses: ['my-courses'] as const,
  lesson: (id: string) => ['lesson', id] as const,
  playback: (id: string) => ['playback', id] as const,
  liveClasses: (scope: 'upcoming' | 'past') => ['live-classes', scope] as const,
  liveClass: (id: string) => ['live-class', id] as const,
  myOrders: ['my-orders'] as const,
  doubts: (courseId: string, filter: 'all' | 'mine') => ['doubts', courseId, filter] as const,
  doubt: (id: string) => ['doubt', id] as const,
  batches: ['batches'] as const,
  batch: (id: string) => ['batch', id] as const,
  batchMessages: (id: string) => ['batch-messages', id] as const,
  recording: (id: string) => ['recording', id] as const,
  notifications: ['notifications'] as const,
  appConfig: ['app-config'] as const,
  quizAttempt: (id: string) => ['quiz-attempt', id] as const,
  unreadNotifications: ['notifications', 'unread'] as const,
};

const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });

export function useCategories() {
  return useQuery({ queryKey: queryKeys.categories, queryFn: () => apiFetch<Category[]>('/v1/categories') });
}

export function useCourses(filters: { category?: string; search?: string } = {}) {
  return useInfiniteQuery({
    queryKey: queryKeys.courses(filters),
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ page: String(pageParam) });
      if (filters.category) params.set('category', filters.category);
      if (filters.search) params.set('search', filters.search);
      return apiFetch<CoursePage>(`/v1/courses?${params.toString()}`);
    },
    getNextPageParam: last => (last.page * last.pageSize < last.total ? last.page + 1 : undefined),
  });
}

export function useCourse(slug: string) {
  return useQuery({
    queryKey: queryKeys.course(slug),
    queryFn: () => apiFetch<CourseDetail>(`/v1/courses/${encodeURIComponent(slug)}`),
  });
}

export function useMyCourses() {
  return useQuery({ queryKey: queryKeys.myCourses, queryFn: () => apiFetch<MyCourse[]>('/v1/my/courses') });
}

export function useLesson(id: string) {
  return useQuery({ queryKey: queryKeys.lesson(id), queryFn: () => apiFetch<LessonDetail>(`/v1/lessons/${id}`) });
}

export function usePlayback(id: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.playback(id),
    queryFn: () => apiFetch<Playback>(`/v1/lessons/${id}/playback`),
    enabled,
    staleTime: 60 * 60 * 1000,
  });
}

export function useSaveProgress(lessonId: string) {
  const client = useQueryClient();
  return useMutation({
    // A video completes only by being watched; `completed` is for reading lessons.
    mutationFn: (body: { positionSeconds: number; durationSeconds?: number; completed?: boolean }) =>
      apiFetch<{ positionSeconds: number; watchedSeconds: number; isCompleted: boolean }>(`/v1/lessons/${lessonId}/progress`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    onSuccess: (result, _vars) => {
      if (result.isCompleted) {
        client.invalidateQueries({ queryKey: ['course'] });
        client.invalidateQueries({ queryKey: queryKeys.myCourses });
        client.invalidateQueries({ queryKey: queryKeys.lesson(lessonId) });
      }
    },
  });
}

export function useLiveClasses(scope: 'upcoming' | 'past') {
  return useQuery({
    queryKey: queryKeys.liveClasses(scope),
    queryFn: () => apiFetch<LiveClass[]>(`/v1/live-classes?scope=${scope}`),
    // Join buttons depend on the clock.
    refetchInterval: 60_000,
  });
}

export function useLiveClass(id: string) {
  return useQuery({
    queryKey: queryKeys.liveClass(id),
    queryFn: () => apiFetch<LiveClassDetail>(`/v1/live-classes/${id}`),
    refetchInterval: 30_000,
  });
}

export function useJoinLiveClass(id: string) {
  return useMutation({
    mutationFn: () => apiFetch<JoinInfo>(`/v1/live-classes/${id}/join`, { method: 'POST' }),
  });
}

export function invalidatePurchases(client: QueryClient) {
  for (const key of [['course'], ['courses'], queryKeys.myCourses, queryKeys.myOrders, ['live-classes'], ['live-class']]) {
    client.invalidateQueries({ queryKey: key });
  }
}

export function useCreateOrder() {
  return useMutation({
    mutationFn: (item: { courseId: string } | { liveClassId: string }) =>
      apiFetch<CreateOrderResult>('/v1/orders', post(item)),
  });
}

export function useVerifyPayment() {
  return useMutation({
    mutationFn: (body: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }) =>
      apiFetch<VerifyResult>('/v1/payments/razorpay/verify', post(body)),
  });
}

export function useMyOrders() {
  return useQuery({ queryKey: queryKeys.myOrders, queryFn: () => apiFetch<Order[]>('/v1/my/orders') });
}

export function useCourseDoubts(courseId: string, filter: 'all' | 'mine') {
  return useQuery({
    queryKey: queryKeys.doubts(courseId, filter),
    queryFn: () =>
      apiFetch<{ items: DoubtItem[] }>(`/v1/courses/${courseId}/doubts?filter=${filter}`).then(r => r.items),
  });
}

export function useDoubt(id: string) {
  return useQuery({ queryKey: queryKeys.doubt(id), queryFn: () => apiFetch<DoubtDetail>(`/v1/doubts/${id}`) });
}

export function useAskDoubt(courseId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { title: string; body: string; lessonId?: string }) =>
      apiFetch<DoubtItem>(`/v1/courses/${courseId}/doubts`, post(body)),
    onSuccess: () => client.invalidateQueries({ queryKey: ['doubts', courseId] }),
  });
}

export function useReplyToDoubt(doubtId: string, courseId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => apiFetch<DoubtReply>(`/v1/doubts/${doubtId}/replies`, post({ body })),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.doubt(doubtId) });
      if (courseId) client.invalidateQueries({ queryKey: ['doubts', courseId] });
    },
  });
}

export function useUpdateProfile() {
  const setProfile = useSession(s => s.setProfile);
  return useMutation({
    mutationFn: (body: { fullName: string; email: string | null }) =>
      apiFetch<ProfileDto>('/v1/me', { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: profile => setProfile(profile),
  });
}

// --- Batches: a student's small group, its classes, and a private chat with the teacher ---

export function useMyBatches() {
  return useQuery({
    queryKey: queryKeys.batches,
    queryFn: () => apiFetch<Batch[]>('/v1/batches'),
    refetchInterval: 30_000,
  });
}

export function useBatch(id: string) {
  return useQuery({
    queryKey: queryKeys.batch(id),
    queryFn: () => apiFetch<BatchDetail>(`/v1/batches/${id}`),
    refetchInterval: 60_000,
  });
}

export function useBatchMessages(id: string) {
  return useQuery({
    queryKey: queryKeys.batchMessages(id),
    queryFn: () => apiFetch<BatchMessage[]>(`/v1/batches/${id}/messages`),
    // New messages show up within a few seconds while the chat is open.
    refetchInterval: 5_000,
  });
}

export function useSendBatchMessage(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { body: string; replyToId?: string }) =>
      apiFetch<BatchMessage>(`/v1/batches/${id}/messages`, post(body)),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.batchMessages(id) }),
  });
}

export function useMarkBatchRead(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch(`/v1/batches/${id}/read`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.batches }),
  });
}

export function useRecordingPlayback(id: string) {
  return useQuery({
    queryKey: queryKeys.recording(id),
    queryFn: () => apiFetch<Playback>(`/v1/recordings/${id}/playback`),
    staleTime: 60 * 60 * 1000,
  });
}

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  // Where tapping it goes, e.g. { screen: 'Batch', batchId }.
  data: Record<string, string>;
  isRead: boolean;
  createdAt: string;
}

export function useNotifications() {
  return useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () => apiFetch<AppNotification[]>('/v1/notifications'),
  });
}

// The bell's badge. Checked every half minute, which also notices quickly when this phone was
// signed out because the student signed in on another one.
export function useUnreadNotifications() {
  const ready = useSession(s => s.status === 'ready');
  return useQuery({
    queryKey: queryKeys.unreadNotifications,
    queryFn: () => apiFetch<{ count: number }>('/v1/notifications/unread-count'),
    enabled: ready,
    refetchInterval: 30_000,
  });
}

// Marks the given notifications read, or all of them.
export function useMarkNotificationsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) => apiFetch<void>('/v1/notifications/read', post(ids ? { ids } : {})),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.notifications }),
  });
}

// Sends this phone's push address to the API (after the student allows notifications).
export function savePushToken(pushToken: string | null) {
  return apiFetch<void>('/v1/me/device-session/push-token', {
    method: 'PUT',
    body: JSON.stringify({ pushToken }),
  });
}

// Support contacts and the minimum app version, from the API. Not every API has it yet, so a
// failure is quiet and the app's own values are used.
export function useAppConfig() {
  return useQuery({
    queryKey: queryKeys.appConfig,
    queryFn: () => apiFetch<AppConfig>('/v1/app/config'),
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
}

// FLP's support channels: the API's values where set, else the ones built into the app.
export function useSupport(): typeof SUPPORT {
  const fromApi = useAppConfig().data?.support;
  return {
    email: fromApi?.email || SUPPORT.email,
    phone: fromApi?.phone || SUPPORT.phone,
    whatsapp: fromApi?.whatsapp || SUPPORT.whatsapp,
    website: fromApi?.website || SUPPORT.website,
    hours: fromApi?.hours || SUPPORT.hours,
  };
}

// A batch student says how they'll attend one class: online (from the app) or offline (classroom).
export function useSetAttendanceMode(classId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (mode: AttendanceMode) =>
      apiFetch<ClassAttendance>(`/v1/live-classes/${classId}/attendance-mode`, {
        method: 'PUT',
        body: JSON.stringify({ mode }),
      }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.liveClass(classId) });
      client.invalidateQueries({ queryKey: ['batch'] });
      client.invalidateQueries({ queryKey: queryKeys.batches });
    },
  });
}

// Starts a chapter's quiz (3 random questions), or reopens the unanswered one.
export function useStartQuiz() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (sectionId: string) => apiFetch<QuizAttempt>(`/v1/sections/${sectionId}/quiz`, { method: 'POST' }),
    onSuccess: attempt => {
      client.setQueryData(queryKeys.quizAttempt(attempt.id), attempt);
      client.invalidateQueries({ queryKey: ['course'] });
    },
  });
}

// An attempt; while the AI is marking it, it is checked again every few seconds.
export function useQuizAttempt(id: string | null) {
  return useQuery({
    queryKey: queryKeys.quizAttempt(id ?? 'none'),
    queryFn: () => apiFetch<QuizAttempt>(`/v1/quiz-attempts/${id}`),
    enabled: Boolean(id),
    refetchInterval: query => (query.state.data?.status === 'grading' ? 3_000 : false),
  });
}

export function useSubmitQuiz(attemptId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (answers: Array<{ questionId: string; answer: string }>) =>
      apiFetch<QuizAttempt>(`/v1/quiz-attempts/${attemptId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers }),
      }),
    onSuccess: attempt => {
      client.setQueryData(queryKeys.quizAttempt(attempt.id), attempt);
      client.invalidateQueries({ queryKey: ['course'] });
    },
  });
}
