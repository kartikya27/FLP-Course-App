import { useEffect } from 'react';
import { NativeModules, Platform } from 'react-native';

type ScreenSecure = { setSecure: (secure: boolean) => void };
const native: ScreenSecure | undefined = NativeModules.FlpScreenSecure;

// Several players can be on screen during a navigation transition; stay secure while any is.
let holders = 0;

// While the calling screen is mounted, Android blocks screenshots and screen recording of the
// app, so paid videos can't be captured. (iOS has no equivalent switch.)
export function useScreenSecure() {
  useEffect(() => {
    if (Platform.OS !== 'android' || !native) return;
    holders += 1;
    if (holders === 1) native.setSecure(true);
    return () => {
      holders -= 1;
      if (holders === 0) native.setSecure(false);
    };
  }, []);
}
