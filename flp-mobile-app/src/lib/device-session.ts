import { createMMKV } from 'react-native-mmkv';

// This phone's id and its current sign-in session. A student may be signed in on one phone at a
// time: the API answers SESSION_REPLACED to a phone whose session was taken by another.
const storage = createMMKV({ id: 'flp-device' });
const DEVICE_ID = 'deviceId';
const SESSION_ID = 'sessionId';
const SESSION_USER = 'sessionUserId';

function randomId(): string {
  const hex = '0123456789abcdef';
  let id = '';
  for (let i = 0; i < 32; i++) id += hex[Math.floor(Math.random() * 16)];
  return `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
}

// Chosen once per install.
export function deviceId(): string {
  let id = storage.getString(DEVICE_ID);
  if (!id) {
    id = randomId();
    storage.set(DEVICE_ID, id);
  }
  return id;
}

export function currentDeviceSession(): string | undefined {
  return storage.getString(SESSION_ID);
}

// Whether this phone has its own session for this user.
export function hasDeviceSessionFor(userId: string): boolean {
  return Boolean(storage.getString(SESSION_ID)) && storage.getString(SESSION_USER) === userId;
}

export function saveDeviceSession(userId: string, sessionId: string): void {
  storage.set(SESSION_ID, sessionId);
  storage.set(SESSION_USER, userId);
}

export function clearDeviceSession(): void {
  storage.remove(SESSION_ID);
  storage.remove(SESSION_USER);
}
