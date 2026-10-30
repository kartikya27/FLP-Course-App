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
  isCompleted: boolean;
}

export interface CourseDetail extends CourseCard {
  description: string;
  expiresAt: string | null;
  progress: Progress | null;
  sections: Array<{ id: string; title: string; lessons: LessonSummary[] }>;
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
  isCompleted: boolean;
}

export interface Playback {
  url: string;
  expiresAt: string;
}

export interface LiveClass {
  id: string;
  title: string;
  description: string;
  instructorName: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  status: LiveStatus;
  course: { id: string; slug: string; title: string } | null;
  pricePaise: number | null;
  hasAccess: boolean;
  canJoin: boolean;
  joinOpensAt: string;
}

export interface JoinInfo {
  meetingNumber: string;
  passcode: string;
  signature: string;
  sdkKey: string;
  displayName: string;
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
