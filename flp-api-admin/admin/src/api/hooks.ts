import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import type {
  QuizBank,
  QuizCourse,
  QuizReport,
  QuizReportList,
  QuizVerdict,
  AttendanceClass,
  AttendanceMode,
  AttendanceSheet,
  AttendanceStatus,
  BatchRegister,
  Batch,
  BatchDetail,
  BatchStatus,
  Branch,
  ChatMessage,
  ClassRecording,
  StaffMe,
  Teacher,
  TeacherRow,
  AdminCourse,
  AdminCourseRow,
  AdminDoubt,
  AdminEnrollment,
  AdminLesson,
  AdminLiveClass,
  AdminOrder,
  AdminSection,
  AdminStudent,
  CourseStudent,
  StudentBatch,
  AdminCategory,
  Category,
  Dashboard,
  DoubtThread,
  OrderStatus,
} from './types'

const json = (method: string, body?: unknown): RequestInit =>
  body === undefined ? { method } : { method, body: JSON.stringify(body) }

export const keys = {
  dashboard: ['dashboard'] as const,
  sentNotifications: ['sent-notifications'] as const,
  categories: ['categories'] as const,
  adminCategories: ['admin-categories'] as const,
  courses: ['admin-courses'] as const,
  course: (id: string) => ['admin-course', id] as const,
  live: (scope?: 'upcoming' | 'past' | 'all') => ['admin-live', scope ?? 'default'] as const,
  students: (search: string, branchId = '') => ['admin-students', search, branchId] as const,
  branches: ['branches'] as const,
  student: (id: string) => ['admin-student', id] as const,
  courseStudents: (courseId: string) => ['course-students', courseId] as const,
  orders: (status?: OrderStatus) => ['admin-orders', status ?? 'all'] as const,
  doubts: (status?: 'open' | 'answered') => ['admin-doubts', status ?? 'all'] as const,
  doubt: (id: string) => ['doubt', id] as const,
  staffMe: ['staff-me'] as const,
  teachers: ['teachers'] as const,
  adminBatches: ['admin-batches'] as const,
  staffBatches: ['staff-batches'] as const,
  staffBatch: (id: string) => ['staff-batch', id] as const,
  messages: (batchId: string) => ['batch-messages', batchId] as const,
  staffLive: (scope: 'upcoming' | 'past') => ['staff-live', scope] as const,
  recordings: (classId: string) => ['recordings', classId] as const,
  attendanceClasses: (batchId?: string) => ['attendance-classes', batchId ?? 'all'] as const,
  attendanceSheet: (classId: string) => ['attendance-sheet', classId] as const,
  register: (batchId: string) => ['attendance-register', batchId] as const,
  quizCourses: ['quiz-courses'] as const,
  quizBank: (sectionId: string) => ['quiz-bank', sectionId] as const,
  quizReports: (filter: string) => ['quiz-reports', filter] as const,
  quizReport: (id: string) => ['quiz-report', id] as const,
}

export function useDashboard() {
  return useQuery({ queryKey: keys.dashboard, queryFn: () => apiFetch<Dashboard>('/v1/admin/dashboard') })
}

export function useCategories() {
  return useQuery({ queryKey: keys.categories, queryFn: () => apiFetch<Category[]>('/v1/categories') })
}

export function useAdminCourses() {
  return useQuery({ queryKey: keys.courses, queryFn: () => apiFetch<AdminCourseRow[]>('/v1/admin/courses') })
}

export function useAdminCourse(id: string) {
  return useQuery({ queryKey: keys.course(id), queryFn: () => apiFetch<AdminCourse>(`/v1/admin/courses/${id}`) })
}

export type CourseInput = Partial<
  Pick<
    AdminCourse,
    | 'title'
    | 'slug'
    | 'categoryId'
    | 'shortDescription'
    | 'description'
    | 'instructorName'
    | 'teacherId'
    | 'pricePaise'
    | 'validityDays'
    | 'status'
  >
>

// Categories: the topics students browse courses by. Admins manage them here.
export function useAdminCategories() {
  return useQuery({ queryKey: keys.adminCategories, queryFn: () => apiFetch<AdminCategory[]>('/v1/admin/categories') })
}

export type CategoryInput = { name: string; slug?: string; sortOrder?: number }

export function useSaveCategory() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: CategoryInput & { id?: string }) =>
      id
        ? apiFetch<AdminCategory>(`/v1/admin/categories/${id}`, json('PATCH', body))
        : apiFetch<AdminCategory>('/v1/admin/categories', json('POST', body)),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: keys.adminCategories })
      client.invalidateQueries({ queryKey: keys.categories })
      client.invalidateQueries({ queryKey: keys.courses })
    },
  })
}

export function useCreateCourse() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: CourseInput) => apiFetch<AdminCourse>('/v1/admin/courses', json('POST', body)),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.courses }),
  })
}

// Every curriculum and course edit refreshes the editor and the course list.
function useCourseMutation<V, R = unknown>(courseId: string, request: (vars: V) => Promise<R>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: keys.course(courseId) })
      client.invalidateQueries({ queryKey: keys.courses })
    },
  })
}

export function useUpdateCourse(courseId: string) {
  return useCourseMutation(courseId, (body: CourseInput) =>
    apiFetch<AdminCourse>(`/v1/admin/courses/${courseId}`, json('PATCH', body)),
  )
}

export function useAddSection(courseId: string) {
  return useCourseMutation(courseId, (title: string) =>
    apiFetch<AdminSection>(`/v1/admin/courses/${courseId}/sections`, json('POST', { title })),
  )
}

export function useRenameSection(courseId: string) {
  return useCourseMutation(courseId, ({ id, title }: { id: string; title: string }) =>
    apiFetch(`/v1/admin/sections/${id}`, json('PATCH', { title })),
  )
}

export function useDeleteSection(courseId: string) {
  return useCourseMutation(courseId, (id: string) => apiFetch(`/v1/admin/sections/${id}`, { method: 'DELETE' }))
}

export function useReorderSections(courseId: string) {
  return useCourseMutation(courseId, (sectionIds: string[]) =>
    apiFetch(`/v1/admin/courses/${courseId}/sections/order`, json('PUT', { sectionIds })),
  )
}

export type LessonInput = Partial<Omit<AdminLesson, 'id' | 'sortOrder'>>

export function useAddLesson(courseId: string) {
  return useCourseMutation(courseId, ({ sectionId, lesson }: { sectionId: string; lesson: LessonInput }) =>
    apiFetch<AdminLesson>(`/v1/admin/sections/${sectionId}/lessons`, json('POST', lesson)),
  )
}

export function useUpdateLesson(courseId: string) {
  return useCourseMutation(courseId, ({ id, lesson }: { id: string; lesson: LessonInput }) =>
    apiFetch<AdminLesson>(`/v1/admin/lessons/${id}`, json('PATCH', lesson)),
  )
}

export interface VideoUploadTicket {
  videoId: string
  libraryId: string
  expiresAt: number
  signature: string
  endpoint: string
}

// Creates an empty Bunny video and a signed upload; the file then goes straight to Bunny.
export function useCreateVideoUpload() {
  return useMutation({
    mutationFn: (title: string) => apiFetch<VideoUploadTicket>('/v1/admin/videos/uploads', json('POST', { title })),
  })
}

export function useDeleteLesson(courseId: string) {
  return useCourseMutation(courseId, (id: string) => apiFetch(`/v1/admin/lessons/${id}`, { method: 'DELETE' }))
}

export function useReorderLessons(courseId: string) {
  return useCourseMutation(courseId, ({ sectionId, lessonIds }: { sectionId: string; lessonIds: string[] }) =>
    apiFetch(`/v1/admin/sections/${sectionId}/lessons/order`, json('PUT', { lessonIds })),
  )
}

export function useAdminLiveClasses(scope?: 'upcoming' | 'past' | 'all', enabled = true) {
  return useQuery({
    enabled,
    queryKey: keys.live(scope),
    queryFn: () => apiFetch<AdminLiveClass[]>(`/v1/admin/live-classes${scope ? `?scope=${scope}` : ''}`),
  })
}

export interface LiveClassInput {
  title: string
  description: string
  teacherId: string
  startsAt: string
  durationMinutes: number
  courseId: string | null
  batchId?: string | null
  pricePaise: number | null
  // Create the Zoom meeting through FLP's Zoom account.
  autoZoom: boolean
  zoomMeetingId?: string | null
  zoomPasscode?: string | null
}

function useLiveMutation<V, R = unknown>(request: (vars: V) => Promise<R>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      for (const key of ['admin-live', 'staff-live', 'staff-batch', 'staff-batches', 'admin-batches']) {
        client.invalidateQueries({ queryKey: [key] })
      }
      client.invalidateQueries({ queryKey: keys.dashboard })
    },
  })
}

export const useCreateLiveClass = () =>
  useLiveMutation((body: LiveClassInput) => apiFetch<AdminLiveClass>('/v1/admin/live-classes', json('POST', body)))

export const useUpdateLiveClass = () =>
  useLiveMutation(({ id, body }: { id: string; body: Partial<LiveClassInput> }) =>
    apiFetch<AdminLiveClass>(`/v1/admin/live-classes/${id}`, json('PATCH', body)),
  )

export const useCancelLiveClass = () =>
  useLiveMutation((id: string) => apiFetch<AdminLiveClass>(`/v1/admin/live-classes/${id}/cancel`, { method: 'POST' }))

// A batch class's teacher (or the admin) renames, moves or cancels it.
export interface ClassEditInput {
  title?: string
  description?: string
  startsAt?: string
  durationMinutes?: number
}

export const useEditClass = () =>
  useLiveMutation(({ id, body }: { id: string; body: ClassEditInput }) =>
    apiFetch<AdminLiveClass>(`/v1/staff/live-classes/${id}`, json('PATCH', body)),
  )

export const useCancelClass = () =>
  useLiveMutation((id: string) => apiFetch<AdminLiveClass>(`/v1/staff/live-classes/${id}/cancel`, { method: 'POST' }))

// branchId: a branch's id, 'none' for students without one, or '' for everyone.
export function useStudents(search: string, branchId = '') {
  return useQuery({
    queryKey: keys.students(search, branchId),
    queryFn: () => {
      const params = new URLSearchParams({ page: '1' })
      if (search) params.set('search', search)
      if (branchId) params.set('branchId', branchId)
      return apiFetch<{ items: AdminStudent[]; total: number }>(`/v1/admin/students?${params.toString()}`)
    },
  })
}

export function useAddStudent() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { phone: string; fullName: string; email: string | null; branchId: string | null }) =>
      apiFetch<AdminStudent>('/v1/admin/students', json('POST', body)),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin-students'] }),
  })
}

export function useStudent(id: string) {
  return useQuery({
    queryKey: keys.student(id),
    queryFn: () =>
      apiFetch<{ student: AdminStudent; enrollments: AdminEnrollment[]; batches: StudentBatch[]; orders: AdminOrder[] }>(
        `/v1/admin/students/${id}`,
      ),
  })
}

function useStudentMutation<V>(studentId: string, request: (vars: V) => Promise<unknown>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: keys.student(studentId) })
      client.invalidateQueries({ queryKey: ['admin-students'] })
      client.invalidateQueries({ queryKey: keys.dashboard })
    },
  })
}

export const useUpdateStudent = (studentId: string) =>
  useStudentMutation(studentId, (body: { status?: 'active' | 'blocked'; fullName?: string; branchId?: string | null }) =>
    apiFetch<AdminStudent>(`/v1/admin/students/${studentId}`, json('PATCH', body)),
  )

export const useGrantAccess = (studentId: string) =>
  useStudentMutation(
    studentId,
    (body: ({ courseId: string } | { liveClassId: string }) & { expiresAt: string | null }) =>
      apiFetch<AdminEnrollment>(`/v1/admin/students/${studentId}/enrollments`, json('POST', body)),
  )

export const useRevokeAccess = (studentId: string) =>
  useStudentMutation(studentId, (enrollmentId: string) =>
    apiFetch(`/v1/admin/enrollments/${enrollmentId}`, { method: 'DELETE' }),
  )

export const useRemoveFromBatch = (studentId: string) =>
  useStudentMutation(studentId, (batchId: string) =>
    apiFetch(`/v1/admin/batches/${batchId}/members/${studentId}`, { method: 'DELETE' }),
  )

// Who has a course (admin).
export function useCourseStudents(courseId: string) {
  return useQuery({
    queryKey: keys.courseStudents(courseId),
    queryFn: () => apiFetch<CourseStudent[]>(`/v1/admin/courses/${courseId}/students`),
  })
}

export function useRemoveCourseStudent(courseId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (enrollmentId: string) => apiFetch(`/v1/admin/enrollments/${enrollmentId}`, { method: 'DELETE' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: keys.courseStudents(courseId) })
      client.invalidateQueries({ queryKey: ['admin-student'] })
      client.invalidateQueries({ queryKey: ['admin-students'] })
      client.invalidateQueries({ queryKey: keys.dashboard })
    },
  })
}

export function useAdminOrders(status?: OrderStatus) {
  return useQuery({
    queryKey: keys.orders(status),
    queryFn: () =>
      apiFetch<{ items: AdminOrder[]; total: number; totals: { paidPaise: number; paidCount: number } }>(
        `/v1/admin/orders${status ? `?status=${status}` : ''}`,
      ),
  })
}

export function useAdminDoubts(status?: 'open' | 'answered') {
  return useQuery({
    queryKey: keys.doubts(status),
    queryFn: () => apiFetch<AdminDoubt[]>(`/v1/staff/doubts${status ? `?status=${status}` : ''}`),
  })
}

export function useDoubtThread(id: string) {
  return useQuery({ queryKey: keys.doubt(id), queryFn: () => apiFetch<DoubtThread>(`/v1/doubts/${id}`) })
}

// Removing a doubt (admin or the course's teacher) or a reply.
export function useDeleteDoubt() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/v1/doubts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['admin-doubts'] })
      client.invalidateQueries({ queryKey: keys.dashboard })
    },
  })
}

export function useDeleteDoubtReply(doubtId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (replyId: string) => apiFetch(`/v1/doubt-replies/${replyId}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.doubt(doubtId) }),
  })
}

export function useAnswerDoubt(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: string) => apiFetch(`/v1/doubts/${id}/replies`, json('POST', { body })),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: keys.doubt(id) })
      client.invalidateQueries({ queryKey: ['admin-doubts'] })
      client.invalidateQueries({ queryKey: keys.dashboard })
    },
  })
}

// --- Who is logged in (admin or teacher), and whether Zoom is connected ---

export function useStaffMe() {
  return useQuery({ queryKey: keys.staffMe, queryFn: () => apiFetch<StaffMe>('/v1/staff/me'), staleTime: 60_000 })
}

// --- Teachers (admin) ---

export function useTeachers(onlyActive = false) {
  return useQuery({
    queryKey: [...keys.teachers, onlyActive ? 'active' : 'all'],
    queryFn: () => apiFetch<TeacherRow[]>(`/v1/admin/teachers${onlyActive ? '?status=active' : ''}`),
  })
}

export interface TeacherInput {
  fullName: string
  email: string | null
  phone: string | null
  headline: string
  bio: string
  photoUrl: string | null
  zoomUser: string | null
  branchId: string | null
  status?: 'active' | 'inactive'
}

export function useSaveTeacher() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Partial<TeacherInput> }) =>
      id
        ? apiFetch<Teacher>(`/v1/admin/teachers/${id}`, json('PATCH', body))
        : apiFetch<Teacher>('/v1/admin/teachers', json('POST', body)),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: keys.teachers })
      client.invalidateQueries({ queryKey: keys.courses })
      client.invalidateQueries({ queryKey: ['admin-live'] })
    },
  })
}

// --- Batches ---

export function useAdminBatches() {
  return useQuery({ queryKey: keys.adminBatches, queryFn: () => apiFetch<Batch[]>('/v1/admin/batches') })
}

export function useStaffBatches(enabled = true) {
  return useQuery({ queryKey: keys.staffBatches, queryFn: () => apiFetch<Batch[]>('/v1/staff/batches'), refetchInterval: 15_000, enabled })
}

export function useStaffBatch(id: string) {
  return useQuery({ queryKey: keys.staffBatch(id), queryFn: () => apiFetch<BatchDetail>(`/v1/staff/batches/${id}`) })
}

export interface BatchInput {
  name: string
  description: string
  courseId: string | null
  teacherId: string
  startsOn: string
  endsOn: string | null
  capacity: number | null
  branchId: string | null
  status?: BatchStatus
}

function useBatchMutation<V, R = unknown>(request: (vars: V) => Promise<R>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      for (const key of [keys.adminBatches, keys.staffBatches, ['staff-batch'], ['admin-live'], ['staff-live']]) {
        client.invalidateQueries({ queryKey: key })
      }
    },
  })
}

export const useSaveBatch = () =>
  useBatchMutation(({ id, body }: { id?: string; body: Partial<BatchInput> }) =>
    id ? apiFetch<Batch>(`/v1/admin/batches/${id}`, json('PATCH', body)) : apiFetch<Batch>('/v1/admin/batches', json('POST', body)),
  )

export const useAddBatchMember = (batchId: string) =>
  useBatchMutation(({ userId, mode }: { userId: string; mode: AttendanceMode }) =>
    apiFetch(`/v1/admin/batches/${batchId}/members`, json('POST', { userId, mode })),
  )

// A member's usual way of attending (teachers and the admin).
export function useSetMemberMode(batchId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, mode }: { userId: string; mode: AttendanceMode }) =>
      apiFetch(`/v1/staff/batches/${batchId}/members/${userId}`, json('PATCH', { mode })),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: keys.staffBatch(batchId) })
      client.invalidateQueries({ queryKey: keys.register(batchId) })
      client.invalidateQueries({ queryKey: ['attendance-sheet'] })
    },
  })
}

// Classes to take attendance for (started or about to), newest first.
export function useAttendanceClasses(batchId?: string) {
  return useQuery({
    queryKey: keys.attendanceClasses(batchId),
    queryFn: () => apiFetch<AttendanceClass[]>(`/v1/staff/attendance/classes${batchId ? `?batchId=${batchId}` : ''}`),
  })
}

export function useAttendanceSheet(classId: string) {
  return useQuery({
    queryKey: keys.attendanceSheet(classId),
    queryFn: () => apiFetch<AttendanceSheet>(`/v1/staff/live-classes/${classId}/attendance`),
    // Students joining from the app show up on their own.
    refetchInterval: 30_000,
  })
}

export interface AttendanceMarkInput {
  userId: string
  status: AttendanceStatus | null
  mode?: AttendanceMode
}

export function useMarkAttendance(classId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (marks: AttendanceMarkInput[]) =>
      apiFetch<AttendanceSheet>(`/v1/staff/live-classes/${classId}/attendance`, json('PUT', { marks })),
    onSuccess: (sheet) => {
      client.setQueryData(keys.attendanceSheet(classId), sheet)
      client.invalidateQueries({ queryKey: ['attendance-classes'] })
      client.invalidateQueries({ queryKey: ['attendance-register'] })
      client.invalidateQueries({ queryKey: ['staff-batch'] })
    },
  })
}

export function useBatchRegister(batchId: string) {
  return useQuery({ queryKey: keys.register(batchId), queryFn: () => apiFetch<BatchRegister>(`/v1/staff/batches/${batchId}/attendance`) })
}

export const useRemoveBatchMember = (batchId: string) =>
  useBatchMutation((userId: string) => apiFetch(`/v1/admin/batches/${batchId}/members/${userId}`, { method: 'DELETE' }))

export interface SessionsInput {
  title: string
  description: string
  startsAt: string
  durationMinutes: number
  repeat?: { weekdays: number[]; count: number }
  autoZoom: boolean
}

export const useAddSessions = (batchId: string) =>
  useBatchMutation((body: SessionsInput) =>
    apiFetch<AdminLiveClass[]>(`/v1/staff/batches/${batchId}/sessions`, json('POST', body)),
  )

// --- Batch chat (teacher view: sees every message) ---

export function useBatchMessages(batchId: string) {
  return useQuery({
    queryKey: keys.messages(batchId),
    queryFn: () => apiFetch<ChatMessage[]>(`/v1/staff/batches/${batchId}/messages`),
    refetchInterval: 5_000,
  })
}

export interface SendMessageInput {
  body: string
  kind?: 'announcement' | 'to_student'
  recipientId?: string
  replyToId?: string
}

export function useSendMessage(batchId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: SendMessageInput) => apiFetch<ChatMessage>(`/v1/staff/batches/${batchId}/messages`, json('POST', body)),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.messages(batchId) }),
  })
}

export function useDeleteMessage(batchId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/v1/staff/messages/${id}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.messages(batchId) }),
  })
}

export function useMarkBatchRead(batchId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => apiFetch(`/v1/staff/batches/${batchId}/read`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.staffBatches }),
  })
}

// --- Running a class (teacher of the class, or admin) ---

export function useStaffLiveClasses(scope: 'upcoming' | 'past' = 'upcoming', enabled = true) {
  return useQuery({
    enabled,
    queryKey: keys.staffLive(scope),
    queryFn: () => apiFetch<AdminLiveClass[]>(`/v1/staff/live-classes?scope=${scope}`),
    refetchInterval: 30_000,
  })
}

export const useStartClass = () =>
  useMutation({ mutationFn: (id: string) => apiFetch<{ startUrl: string }>(`/v1/staff/live-classes/${id}/start`) })

export const useExtendClass = () =>
  useLiveMutation(({ id, minutes }: { id: string; minutes: number }) =>
    apiFetch<AdminLiveClass>(`/v1/staff/live-classes/${id}/extend`, json('POST', { minutes })),
  )

export const useEndClass = () =>
  useLiveMutation((id: string) => apiFetch<AdminLiveClass>(`/v1/staff/live-classes/${id}/end`, { method: 'POST' }))

export function useClassRecordings(classId: string, enabled = true) {
  return useQuery({
    queryKey: keys.recordings(classId),
    queryFn: () => apiFetch<ClassRecording[]>(`/v1/staff/live-classes/${classId}/recordings`),
    enabled,
  })
}

// --- Deleting (admin) ---

export type DeletableKind = 'courses' | 'live-classes' | 'batches' | 'teachers' | 'students' | 'categories'

export function useAdminDelete(kind: DeletableKind) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/v1/admin/${kind}/${id}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries(),
  })
}

export type NotificationAudience =
  | { audience: 'all' }
  | { audience: 'course'; courseId: string }
  | { audience: 'batch'; batchId: string }
  | { audience: 'student'; userId: string }

export interface SentNotification {
  id: string
  title: string
  body: string
  audience: string
  recipients: number
  sentAt: string
}

export function useSentNotifications() {
  return useQuery({
    queryKey: keys.sentNotifications,
    queryFn: () => apiFetch<SentNotification[]>('/v1/admin/notifications'),
  })
}

// Sends a notification to students' notification page and phones.
export function useSendNotification() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: NotificationAudience & { title: string; body: string }) =>
      apiFetch<{ recipients: number }>('/v1/admin/notifications', json('POST', body)),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.sentNotifications }),
  })
}

// ---- Chapter quizzes ----

export function useQuizCourses() {
  return useQuery({ queryKey: keys.quizCourses, queryFn: () => apiFetch<QuizCourse[]>('/v1/staff/quiz/courses') })
}

export function useQuizBank(sectionId: string) {
  return useQuery({ queryKey: keys.quizBank(sectionId), queryFn: () => apiFetch<QuizBank>(`/v1/staff/sections/${sectionId}/quiz`) })
}

function useBankMutation<V>(sectionId: string, request: (vars: V) => Promise<unknown>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: (data) => {
      // Routes that answer with the whole bank update it in place; the rest refetch it.
      if (data && typeof data === 'object' && 'questions' in data) client.setQueryData(keys.quizBank(sectionId), data)
      else client.invalidateQueries({ queryKey: keys.quizBank(sectionId) })
      client.invalidateQueries({ queryKey: keys.quizCourses })
    },
  })
}

export const useSaveChapterDescription = (sectionId: string) =>
  useBankMutation(sectionId, (description: string) => apiFetch<QuizBank>(`/v1/staff/sections/${sectionId}`, json('PATCH', { description })))

export const useGenerateQuestions = (sectionId: string) =>
  useBankMutation(sectionId, (count: number) =>
    apiFetch<QuizBank>(`/v1/staff/sections/${sectionId}/quiz-questions/generate`, json('POST', { count })),
  )

export const useAddQuestion = (sectionId: string) =>
  useBankMutation(sectionId, (body: { question: string; answerKey: string }) =>
    apiFetch(`/v1/staff/sections/${sectionId}/quiz-questions`, json('POST', body)),
  )

export const useUpdateQuestion = (sectionId: string) =>
  useBankMutation(sectionId, ({ id, ...body }: { id: string; question?: string; answerKey?: string; active?: boolean }) =>
    apiFetch(`/v1/staff/quiz-questions/${id}`, json('PATCH', body)),
  )

export const useDeleteQuestion = (sectionId: string) =>
  useBankMutation(sectionId, (id: string) => apiFetch(`/v1/staff/quiz-questions/${id}`, { method: 'DELETE' }))

export type QuizReportFilter = 'todo' | 'needs_review' | 'all'

export function useQuizReports(filter: QuizReportFilter) {
  return useQuery({
    queryKey: keys.quizReports(filter),
    queryFn: () => apiFetch<QuizReportList>(`/v1/staff/quiz-attempts?filter=${filter}`),
    refetchInterval: 30_000,
  })
}

export function useQuizReport(id: string) {
  return useQuery({
    queryKey: keys.quizReport(id),
    queryFn: () => apiFetch<QuizReport>(`/v1/staff/quiz-attempts/${id}`),
    // While the AI is still marking, check again shortly.
    refetchInterval: (query) => (query.state.data?.status === 'grading' ? 4_000 : false),
  })
}

export function useReviewQuizReport(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { marks?: Array<{ questionId: string; verdict: QuizVerdict }>; note?: string | null }) =>
      apiFetch<QuizReport>(`/v1/staff/quiz-attempts/${id}`, json('PATCH', body)),
    onSuccess: (report) => {
      client.setQueryData(keys.quizReport(id), report)
      client.invalidateQueries({ queryKey: ['quiz-reports'] })
    },
  })
}

// --- Branches (admin) ---

export function useBranches(enabled = true) {
  return useQuery({ queryKey: keys.branches, queryFn: () => apiFetch<Branch[]>('/v1/admin/branches'), enabled })
}

function useBranchMutation<V>(request: (vars: V) => Promise<unknown>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      for (const key of [keys.branches, ['admin-students'], ['admin-student'], keys.teachers, keys.adminBatches, keys.staffBatches]) {
        client.invalidateQueries({ queryKey: key })
      }
    },
  })
}

export const useSaveBranch = () =>
  useBranchMutation(({ id, body }: { id?: string; body: { name: string; address: string } }) =>
    id ? apiFetch<Branch>(`/v1/admin/branches/${id}`, json('PATCH', body)) : apiFetch<Branch>('/v1/admin/branches', json('POST', body)),
  )

export const useDeleteBranch = () => useBranchMutation((id: string) => apiFetch(`/v1/admin/branches/${id}`, { method: 'DELETE' }))
