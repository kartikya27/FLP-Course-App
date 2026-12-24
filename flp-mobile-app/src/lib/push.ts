import {
  getInitialNotification,
  getMessaging,
  getToken,
  hasPermission,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  requestPermission,
} from '@react-native-firebase/messaging';
import { PermissionsAndroid, Platform } from 'react-native';

// Push notifications through Firebase Cloud Messaging. Everything here is safe to call when
// Firebase isn't set up in this build (no google-services.json): it then does nothing.

export type PushData = Record<string, string>;

function messaging() {
  try {
    return getMessaging();
  } catch {
    return null;
  }
}

// Asks the student to allow notifications (Android 13+ and iOS ask; older Android allows them).
export async function askNotificationPermission(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      if (Number(Platform.Version) < 33) return true;
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      return result === PermissionsAndroid.RESULTS.GRANTED;
    }
    const m = messaging();
    if (!m) return false;
    const status = await requestPermission(m);
    return status === 1 || status === 2; // AUTHORIZED or PROVISIONAL
  } catch {
    return false;
  }
}

// This phone's push address, or null when push isn't available.
export async function currentPushToken(): Promise<string | null> {
  const m = messaging();
  if (!m) return null;
  try {
    return await getToken(m);
  } catch {
    return null;
  }
}

type RemoteMessage = Parameters<Parameters<typeof onMessage>[1]>[0];

const dataOf = (message: RemoteMessage | null): PushData | null =>
  message?.data ? (Object.fromEntries(Object.entries(message.data).map(([k, v]) => [k, String(v)])) as PushData) : null;

// Listens for pushes while the app runs. Returns a function that stops listening.
export function listenForPushes(handlers: {
  // A push arrived while the app is open (the system doesn't show it then).
  onForeground(data: PushData, title?: string, body?: string): void;
  // The student tapped a notification (app in the background, or opened from it).
  onOpened(data: PushData): void;
  onToken(token: string): void;
}): () => void {
  const m = messaging();
  if (!m) return () => {};
  const stops: Array<() => void> = [];
  try {
    stops.push(
      onMessage(m, msg => {
        const data = dataOf(msg);
        if (data) handlers.onForeground(data, msg.notification?.title, msg.notification?.body);
      }),
    );
    stops.push(
      onNotificationOpenedApp(m, msg => {
        const data = dataOf(msg);
        if (data) handlers.onOpened(data);
      }),
    );
    stops.push(onTokenRefresh(m, handlers.onToken));
    getInitialNotification(m)
      .then(msg => {
        const data = dataOf(msg);
        if (data) handlers.onOpened(data);
      })
      .catch(() => {});
  } catch {
    // Firebase isn't set up in this build.
  }
  return () => stops.forEach(stop => stop());
}

// Whether notifications are allowed on this phone right now (without asking).
export async function notificationsAllowed(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      if (Number(Platform.Version) < 33) return true;
      return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    }
    const m = messaging();
    if (!m) return false;
    const status = await hasPermission(m);
    return status === 1 || status === 2;
  } catch {
    return false;
  }
}
