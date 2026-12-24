import * as Keychain from 'react-native-keychain';

// The login token, encrypted with a key of the phone's own key store.
const SERVICE = 'com.flpworldwide.staff.login';

export async function loadToken(): Promise<string | null> {
  try {
    const saved = await Keychain.getGenericPassword({ service: SERVICE });
    return saved ? saved.password : null;
  } catch {
    // The phone lost its key (it happens after some system updates): log in again.
    return null;
  }
}

export async function saveToken(token: string | null) {
  try {
    if (token) await Keychain.setGenericPassword('token', token, { service: SERVICE });
    else await Keychain.resetGenericPassword({ service: SERVICE });
  } catch {
    // Works until the app is closed; then the person logs in again.
  }
}
