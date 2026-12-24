/**
 * @format
 */

import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';
import { AppRegistry } from 'react-native';
import App from './src/App';
import { name as appName } from './app.json';

// Pushes that arrive while the app is closed: the system shows notifications by itself; a
// "signed in on another phone" message is acted on when the app next opens (its next request is
// refused). Firebase may not be set up in this build, hence the try.
try {
  setBackgroundMessageHandler(getMessaging(), async () => {});
} catch {
  // No Firebase in this build.
}

AppRegistry.registerComponent(appName, () => App);
