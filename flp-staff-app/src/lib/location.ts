import { Linking, NativeModules, PermissionsAndroid } from 'react-native';

export interface Position {
  latitude: number;
  longitude: number;
  accuracy: number;
  // The phone uses a fake location app
  mocked: boolean;
}

export class LocationError extends Error {
  constructor(message: string, readonly fix: { title: string; open: () => void } | null = null) {
    super(message);
  }
}

const native: { current: (wantedMetres: number, seconds: number) => Promise<Position> } = NativeModules.FlpLocation;
const { ACCESS_FINE_LOCATION: FINE, ACCESS_COARSE_LOCATION: COARSE } = PermissionsAndroid.PERMISSIONS;

const appSettings = { title: 'Open app settings', open: () => Linking.openSettings() };
const phoneLocation = {
  title: 'Turn on location',
  open: () => Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS'),
};

/** The most exact position the phone finds within a few seconds. */
export async function currentPosition(): Promise<Position> {
  const answer = await PermissionsAndroid.requestMultiple([FINE, COARSE]);

  if (answer[FINE] !== 'granted') {
    throw new LocationError(
      answer[COARSE] === 'granted'
        ? 'Allow the precise location for this app. The approximate one does not show that you are at the office.'
        : 'Allow this app to use your location. It is only used when you mark your attendance.',
      answer[FINE] === 'never_ask_again' || answer[COARSE] === 'granted' ? appSettings : null,
    );
  }

  try {
    return await native.current(40, 15);
  } catch (error) {
    if ((error as { code?: string }).code === 'LOCATION_OFF') {
      throw new LocationError('Location is switched off on your phone.', phoneLocation);
    }
    throw new LocationError('Your location could not be found. Go near a window or outside and try again.');
  }
}

export const openMap = (latitude: number | string, longitude: number | string) =>
  Linking.openURL(`https://www.google.com/maps?q=${latitude},${longitude}`);
