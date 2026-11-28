// Shapes returned by the FLP API (flp-api-admin/api). Dates arrive as ISO strings.

export type LessonType = 'video' | 'pdf' | 'text';
export type LiveStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';

export interface Category {
  id: string;
  name: string;
  slug: string;
}

export interface CourseCard {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  thumbnailUrl: string | null;
  instructorName: string;
  pricePaise: number;
  validityDays: number | null;
  category: { name: string; slug: string } | null;
  lessonCount: number;
  totalDurationSeconds: number;
  isEnrolled: boolean;
}

export interface CoursePage {
  items: CourseCard[];
  page: number;
  pageSize: number;
  total: number;
}

export interface Progress {
  completedLessons: number;
  totalLessons: number;
}

export interface LessonSummary {
  id: string;
  title: string;
  type: LessonType;
  durationSeconds: number | null;
  isFreePreview: boolean;
  isLocked: boolean;
  // Why it's locked: the course isn't bought, or an earlier lesson isn't finished yet.
  lockReason: 'buy' | 'finish_previous' | null;
  isCompleted: boolean;
}

export interface CourseTeacher {
  name: string;
  headline: string;
  bio: string;
  photoUrl: string | null;
}

export interface CourseDetail extends CourseCard {
  description: string;
  // The course's teacher (absent from older APIs, null when none is assigned).
  teacher?: CourseTeacher | null;
  expiresAt: string | null;
  progress: Progress | null;
  // `quiz` is the chapter quiz (absent from older APIs, null when the chapter has none).
  sections: Array<{ id: string; title: string; quiz?: ChapterQuiz | null; lessons: LessonSummary[] }>;
  liveClasses: Array<{ id: string; title: string; startsAt: string; durationMinutes: number; status: LiveStatus }>;
}

export interface MyCourse {
  course: CourseCard;
  progress: Progress;
  nextLessonId: string | null;
  expiresAt: string | null;
}

export interface LessonDetail {
  id: string;
  title: string;
  type: LessonType;
  body: string | null;
  durationSeconds: number | null;
  isFreePreview: boolean;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  sectionTitle: string;
  prevLessonId: string | null;
  nextLessonId: string | null;
  positionSeconds: number;
  // How far the student has really watched; the player won't seek past it until it's finished.
  watchedSeconds: number;
  isCompleted: boolean;
  // The next lesson opens only once this one is finished.
  isNextUnlocked: boolean;
}

export interface Playback {
  url: string;
  expiresAt: string;
  // Sent by the player with each request (Bunny's allowed-referrer check).
  headers?: Record<string, string>;
}

export interface TeacherSummary {
  id: string;
  fullName: string;
  headline: string;
  photoUrl: string | null;
}

export interface LiveClass {
  id: string;
  title: string;
  description: string;
  instructorName: string;
  teacher?: TeacherSummary | null;
  startsAt: string;
  // Includes any minutes the teacher added; the class ends exactly then.
  endsAt: string;
  durationMinutes: number;
  extendedMinutes?: number;
  status: LiveStatus;
  course: { id: string; slug: string; title: string } | null;
  batch?: { id: string; name: string } | null;
  pricePaise: number | null;
  hasAccess: boolean;
  canJoin: boolean;
  joinOpensAt: string;
}

export interface ClassRecordingItem {
  id: string;
  startedAt: string | null;
  durationSeconds: number | null;
}

export type AttendanceMode = 'online' | 'offline';

// A batch student's attendance for one class.
export interface ClassAttendance {
  // online: joins from the app (marked present on joining). offline: in the classroom; the
  // teacher marks them.
  mode: AttendanceMode;
  // The student picked the mode for this class (otherwise it's their usual one).
  modeChosen: boolean;
  status: 'present' | 'absent' | null;
  // Until the class ends, and only while the teacher hasn't marked them.
  canChangeMode: boolean;
}

export interface LiveClassDetail extends LiveClass {
  recordings?: ClassRecordingItem[];
  // Batch classes only (absent from older APIs).
  attendance?: ClassAttendance | null;
}

export interface JoinInfo {
  meetingNumber: string;
  passcode: string;
  // Meeting SDK signature for the in-app room; null until the SDK keys are set on the server.
  signature: string | null;
  sdkKey: string | null;
  // Opens the class in the Zoom app.
  joinUrl: string | null;
  displayName: string;
  endsAt?: string;
}

export interface BatchSession {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  status: LiveStatus;
  canJoin: boolean;
  recordingCount: number;
  attendance?: ClassAttendance;
}

export interface Batch {
  id: string;
  name: string;
  description: string;
  course: { id: string; slug: string; title: string } | null;
  teacher: TeacherSummary;
  startsOn: string;
  endsOn: string | null;
  status: 'active' | 'completed' | 'archived';
  nextClass: BatchSession | null;
  unreadCount: number;
  lastMessage: { body: string; at: string; fromTeacher: boolean } | null;
  // The student's usual way of attending, and their totals over classes that are over.
  myMode?: AttendanceMode;
  attendance?: { held: number; present: number; absent: number };
}

export interface BatchDetail extends Batch {
  sessions: BatchSession[];
}

// What a student sees of their batch chat: announcements, their own messages, and messages to them.
export interface BatchMessage {
  id: string;
  kind: 'announcement' | 'to_teacher' | 'to_student';
  body: string;
  createdAt: string;
  mine: boolean;
  isPrivate: boolean;
  sender: { name: string; isTeacher: boolean };
  replyTo: { id: string; body: string; senderName: string } | null;
}

export type CreateOrderResult =
  | { status: 'enrolled'; orderId: string }
  | {
      status: 'pending';
      orderId: string;
      razorpayOrderId: string;
      amountPaise: number;
      currency: 'INR';
      keyId: string;
      itemTitle: string;
      prefill: { name: string | null; contact: string | null; email: string | null };
    };

export interface VerifyResult {
  status: 'paid';
  orderId: string;
  courseSlug: string | null;
  liveClassId: string | null;
}

export interface Order {
  id: string;
  itemType: 'course' | 'live_class';
  itemTitle: string;
  // Where the purchase opens (absent from older APIs; null once the item was removed).
  courseSlug?: string | null;
  liveClassId?: string | null;
  amountPaise: number;
  currency: string;
  status: 'created' | 'paid' | 'failed' | 'refunded';
  createdAt: string;
  paidAt: string | null;
}

export interface DoubtAuthor {
  displayName: string;
  isStaff: boolean;
}

export interface DoubtItem {
  id: string;
  title: string;
  bodyPreview: string;
  status: 'open' | 'answered';
  replyCount: number;
  lesson: { id: string; title: string } | null;
  author: DoubtAuthor;
  isMine: boolean;
  createdAt: string;
  lastActivityAt: string;
}

export interface DoubtReply {
  id: string;
  body: string;
  author: DoubtAuthor;
  isMine: boolean;
  createdAt: string;
}

export interface DoubtDetail extends DoubtItem {
  body: string;
  course: { id: string; title: string };
  replies: DoubtReply[];
}

// GET /v1/app/config: support contacts and the oldest app version still allowed.
export interface AppConfig {
  support: {
    email: string | null;
    phone: string | null;
    whatsapp: string | null;
    website: string | null;
    hours: string | null;
  };
  minAppVersion: string | null;
  updateUrl: string | null;
}

export type QuizVerdict = 'correct' | 'partly' | 'wrong';
export type QuizStatus = 'open' | 'grading' | 'graded' | 'needs_review';

// A chapter's quiz as the course page shows it.
export interface ChapterQuiz {
  // Questions asked per attempt.
  questions: number;
  // Every lesson of the chapter is completed.
  unlocked: boolean;
  attemptsUsed: number;
  attemptsLeft: number;
  last: { id: string; status: QuizStatus; correct: number | null; partly: number | null; total: number } | null;
}

// One go at a chapter quiz. Marks, feedback and the model answers appear once it is graded.
export interface QuizAttempt {
  id: string;
  sectionId: string;
  chapterTitle: string;
  status: QuizStatus;
  correct: number | null;
  partly: number | null;
  total: number;
  submittedAt: string | null;
  gradedAt: string | null;
  teacherNote: string | null;
  attemptsLeft: number;
  items: Array<{
    questionId: string;
    question: string;
    answer: string | null;
    verdict: QuizVerdict | null;
    feedback: string | null;
    answerKey: string | null;
    byTeacher: boolean;
  }>;
}
