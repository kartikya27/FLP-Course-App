import type { AppStackParamList } from '../navigation/types';

type Target = { [K in keyof AppStackParamList]: [K, AppStackParamList[K]] }[keyof AppStackParamList];

// The screen a notification opens, from the data the API attached to it (null: no screen).
export function notificationTarget(data: Record<string, string>): Target | null {
  switch (data.screen) {
    case 'Batch':
      return data.batchId ? ['Batch', { id: data.batchId }] : null;
    case 'LiveClass':
      return data.liveClassId ? ['LiveClass', { id: data.liveClassId }] : null;
    case 'Doubt':
      return data.doubtId && data.courseId ? ['Doubt', { id: data.doubtId, courseId: data.courseId }] : null;
    case 'CoursePlayer':
      return data.slug ? ['CoursePlayer', { slug: data.slug }] : null;
    case 'Orders':
      return ['Orders', undefined];
    default:
      return null;
  }
}

// Opens a notification's screen with any navigation object.
export function openTarget(navigation: { navigate: unknown }, target: Target): void {
  (navigation.navigate as (screen: string, params?: object) => void)(target[0], target[1]);
}
