import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type AuthStackParamList = {
  Phone: undefined;
  // channel: where the API sent the code (absent when Supabase sent the SMS).
  Otp: { phone: string; channel?: 'whatsapp' | 'sms' | 'demo'; resendInSeconds?: number };
};

export type TabParamList = {
  Home: undefined;
  MyCourses: undefined;
  Live: undefined;
  Batches: undefined;
  Account: undefined;
};

// What the Buy page sells. The price shown is the catalog price; the API charges its own.
export type CheckoutItem =
  | { kind: 'course'; courseId: string; slug: string; title: string; pricePaise: number }
  | { kind: 'live'; liveClassId: string; title: string; pricePaise: number };

export type AppStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  Courses: { category?: string } | undefined;
  CourseDetail: { slug: string };
  Checkout: CheckoutItem;
  PaymentSuccess: CheckoutItem;
  CoursePlayer: { slug: string };
  Lesson: { lessonId: string };
  LiveClass: { id: string };
  Recording: { id: string; title: string };
  Batch: { id: string; name?: string };
  DoubtsHome: undefined;
  CourseDoubts: { courseId: string; courseTitle: string };
  Doubt: { id: string; courseId: string };
  AskDoubt: { courseId: string; courseTitle: string; lessonId?: string; lessonTitle?: string };
  EditProfile: undefined;
  Orders: undefined;
  Help: undefined;
  About: undefined;
  Notifications: undefined;
  PdfReader: { lessonId: string; title: string };
  // A chapter quiz: starts (or reopens) the attempt, or shows `attemptId` when given.
  Quiz: { sectionId: string; chapterTitle: string; attemptId?: string };
};

export type AppScreenProps<T extends keyof AppStackParamList> = NativeStackScreenProps<AppStackParamList, T>;
export type TabScreenProps<T extends keyof TabParamList> = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, T>,
  NativeStackScreenProps<AppStackParamList>
>;
