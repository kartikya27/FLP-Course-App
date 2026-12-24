// Shapes returned by the FLP API's admin routes. Dates arrive as ISO strings.

export type CourseStatus = 'draft' | 'published' | 'archived'
export type LessonType = 'video' | 'pdf' | 'text'
export type LiveStatus = 'scheduled' | 'live' | 'ended' | 'cancelled'
export type OrderStatus = 'created' | 'paid' | 'failed' | 'refunded'

export interface Category {
  id: string
  name: string
  slug: string
}

export interface AdminCategory extends Category {
  sortOrder: number
  courseCount: number
}

export interface AdminCourseRow {
  id: string
  slug: string
  title: string
  status: CourseStatus
  pricePaise: number
  instructorName: string
  teacherId: string | null
  category: { id: string; name: string } | null
  lessonCount: number
  studentCount: number
  updatedAt: string
}

export interface AdminLesson {
  id: string
  title: string
  type: LessonType
  durationSeconds: number | null
  isFreePreview: boolean
  bunnyVideoId: string | null
  // A PDF lesson's file has been uploaded.
  hasFile: boolean
  body: string | null
  sortOrder: number
}

export interface AdminSection {
  id: string
  title: string
  sortOrder: number
  lessons: AdminLesson[]
}

export interface AdminCourse {
  id: string
  slug: string
  title: string
  shortDescription: string
  description: string
  thumbnailUrl: string | null
  instructorName: string
  teacherId: string | null
  pricePaise: number
  validityDays: number | null
  status: CourseStatus
  publishedAt: string | null
  categoryId: string | null
  createdAt: string
  updatedAt: string
  sections: AdminSection[]
}

export interface AdminLiveClass {
  id: string
  title: string
  description: string
  instructorName: string
  teacher: { id: string; fullName: string } | null
  batch: { id: string; name: string } | null
  startsAt: string
  endsAt: string
  durationMinutes: number
  extendedMinutes: number
  status: LiveStatus
  course: { id: string; title: string } | null
  pricePaise: number | null
  zoomMeetingId: string | null
  // Set when FLP created the meeting in Zoom (it can then be started, ended and recorded from here).
  zoomJoinUrl: string | null
  hasZoomPasscode: boolean
  bookedCount: number
  recordingCount: number
}

export interface AdminStudent {
  id: string
  fullName: string | null
  phone: string | null
  email: string | null
  status: 'active' | 'blocked'
  branchId: string | null
  createdAt: string
  enrollmentCount: number
}

export interface AdminEnrollment {
  id: string
  item: { type: 'course' | 'live_class'; id: string; title: string }
  source: 'purchase' | 'free' | 'admin_assigned'
  status: 'active' | 'revoked'
  startsAt: string
  expiresAt: string | null
  isActive: boolean
}

// A batch the student is in (their page).
export interface StudentBatch {
  id: string
  name: string
  status: BatchStatus
  mode: AttendanceMode
  addedAt: string
}

// Someone with access to a course (the course page).
export interface CourseStudent {
  enrollmentId: string
  student: { id: string; fullName: string | null; phone: string | null }
  source: AdminEnrollment['source']
  startsAt: string
  expiresAt: string | null
  isActive: boolean
}

export interface AdminOrder {
  id: string
  student: { id: string; fullName: string | null; phone: string | null }
  itemType: 'course' | 'live_class'
  itemTitle: string
  amountPaise: number
  status: OrderStatus
  provider: 'razorpay' | 'free'
  razorpayOrderId: string | null
  createdAt: string
  paidAt: string | null
}

export interface Dashboard {
  revenue: { todayPaise: number; weekPaise: number; monthPaise: number }
  paidOrders: { today: number; week: number; month: number }
  students: { total: number; newThisWeek: number }
  activeEnrollments: number
  openDoubts: number
  upcomingLiveClasses: Array<{
    id: string
    title: string
    startsAt: string
    durationMinutes: number
    status: LiveStatus
    courseTitle: string | null
  }>
  recentOrders: AdminOrder[]
}

export interface DoubtAuthor {
  displayName: string
  isStaff: boolean
}

export interface AdminDoubt {
  id: string
  title: string
  bodyPreview: string
  status: 'open' | 'answered'
  replyCount: number
  lesson: { id: string; title: string } | null
  author: DoubtAuthor
  isMine: boolean
  createdAt: string
  lastActivityAt: string
  course: { id: string; title: string }
}

export interface DoubtThread extends AdminDoubt {
  body: string
  replies: Array<{ id: string; body: string; author: DoubtAuthor; isMine: boolean; createdAt: string }>
}

export interface Teacher {
  id: string
  fullName: string
  email: string | null
  phone: string | null
  headline: string
  bio: string
  photoUrl: string | null
  zoomUser: string | null
  status: 'active' | 'inactive'
  branchId: string | null
  hasLogin: boolean
  createdAt: string
}

export interface TeacherRow extends Teacher {
  courseCount: number
  batchCount: number
}

export interface StaffMe {
  role: 'admin' | 'teacher'
  teacher: Teacher | null
  zoomConnected: boolean
}

export type BatchStatus = 'active' | 'completed' | 'archived'

export interface Batch {
  id: string
  name: string
  description: string
  course: { id: string; title: string } | null
  teacher: { id: string; fullName: string }
  startsOn: string
  endsOn: string | null
  capacity: number | null
  status: BatchStatus
  branchId: string | null
  memberCount: number
  nextClassAt: string | null
  unreadCount?: number
}

export type AttendanceMode = 'online' | 'offline'
export type AttendanceStatus = 'present' | 'absent'

export interface BatchMember {
  id: string
  fullName: string | null
  phone: string | null
  addedAt: string
  // Usual way of attending: online (joins from the app) or offline (classroom).
  mode: AttendanceMode
  attendance: { held: number; present: number; percent: number | null }
}

export interface BatchDetail {
  batch: Batch
  members: BatchMember[]
  sessions: AdminLiveClass[]
}

export type MessageKind = 'announcement' | 'to_teacher' | 'to_student'

export interface ChatMessage {
  id: string
  kind: MessageKind
  body: string
  createdAt: string
  mine: boolean
  sender: { id: string; name: string; isTeacher: boolean }
  recipient: { id: string; name: string } | null
  replyTo: { id: string; body: string; senderName: string } | null
}

export interface ClassRecording {
  id: string
  status: 'pending' | 'copying' | 'ready' | 'failed'
  recordingType: string
  startedAt: string | null
  endedAt: string | null
  fileSize: number | null
  error: string | null
}

export interface AttendanceClass {
  id: string
  title: string
  startsAt: string
  endsAt: string
  status: LiveStatus
  batch: { id: string; name: string } | null
  teacherName: string | null
  students: number
  present: number
  absent: number
}

export interface AttendanceStudent {
  userId: string
  fullName: string | null
  // null when not (or no longer) a member of the batch.
  memberMode: AttendanceMode | null
  mode: AttendanceMode
  // The student picked online/offline for this class in the app.
  modeChosen: boolean
  status: AttendanceStatus | null
  // Marked by joining from the app, not by a teacher.
  auto: boolean
  markedByName: string | null
  markedAt: string | null
  joinedAt: string | null
}

export interface AttendanceSheet {
  liveClass: {
    id: string
    title: string
    startsAt: string
    endsAt: string
    status: LiveStatus
    batch: { id: string; name: string } | null
    teacherName: string | null
  }
  canMark: boolean
  counts: { total: number; present: number; absent: number; unmarked: number; offline: number }
  students: AttendanceStudent[]
}

export interface BatchRegister {
  classes: Array<{ id: string; title: string; startsAt: string; held: boolean }>
  students: Array<{
    userId: string
    fullName: string | null
    mode: AttendanceMode
    held: number
    present: number
    absent: number
    percent: number | null
    marks: Record<string, { status: AttendanceStatus | null; mode: AttendanceMode }>
  }>
}

export type QuizVerdict = 'correct' | 'partly' | 'wrong'
export type QuizAttemptStatus = 'open' | 'grading' | 'graded' | 'needs_review'

export interface QuizCourse {
  id: string
  title: string
  status: string
  chapters: Array<{ id: string; title: string; hasDescription: boolean; questions: number }>
}

export interface QuizQuestion {
  id: string
  question: string
  // What a correct answer must say; the AI marks against it.
  answerKey: string
  source: 'ai' | 'staff'
  active: boolean
  createdAt: string
}

export interface QuizBank {
  section: { id: string; title: string; description: string; course: { id: string; title: string } }
  aiEnabled: boolean
  questionsPerQuiz: number
  questions: QuizQuestion[]
}

export interface QuizReportSummary {
  id: string
  student: { id: string; fullName: string | null }
  course: { id: string; title: string }
  chapter: { id: string; title: string }
  status: QuizAttemptStatus
  correct: number | null
  partly: number | null
  total: number
  submittedAt: string | null
  reviewed: boolean
}

export interface QuizReport extends QuizReportSummary {
  items: Array<{
    questionId: string
    question: string
    answerKey: string
    answer: string | null
    verdict: QuizVerdict | null
    feedback: string | null
    byTeacher: boolean
  }>
  teacherNote: string | null
  gradingError: string | null
  reviewedByName: string | null
  reviewedAt: string | null
  gradedAt: string | null
}

export interface QuizReportList {
  counts: { needsReview: number; unreviewed: number }
  items: QuizReportSummary[]
}

// One of FLP's centres. Students, teachers and batches belong to one; courses are global.
export interface Branch {
  id: string
  name: string
  address: string
  studentCount: number
  teacherCount: number
  batchCount: number
  createdAt: string
}
