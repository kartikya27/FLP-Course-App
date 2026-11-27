/* eslint-env jest */
jest.mock('react-native-config', () => ({
  API_URL: 'http://api.test',
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon-key',
}));

jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

// Icons render as plain views named after the icon.
jest.mock('lucide-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return new Proxy(
    { __esModule: true },
    {
      get: (target, name) =>
        name in target ? target[name] : props => React.createElement(View, { ...props, testID: `icon-${String(name)}` }),
    },
  );
});

jest.mock('react-native-video', () => {
  const React = require('react');
  const { View } = require('react-native');
  // Tests drive playback through the element's props (onLoad, onProgress, onEnd) and read seeks
  // from `seeks`.
  const seeks = [];
  const Video = React.forwardRef((props, ref) => {
    React.useImperativeHandle(ref, () => ({ seek: to => seeks.push(to) }));
    return React.createElement(View, {
      accessibilityLabel: 'Video player',
      onLoad: props.onLoad,
      onProgress: props.onProgress,
      onEnd: props.onEnd,
      onError: props.onError,
      rate: props.rate,
    });
  });
  return { __esModule: true, default: Video, seeks };
});

jest.mock('react-native-razorpay', () => ({ __esModule: true, default: { open: jest.fn() } }));

// In-memory MMKV: the real one needs its native module.
jest.mock('react-native-mmkv', () => {
  const stores = new Map();
  return {
    createMMKV: ({ id = 'mmkv.default' } = {}) => {
      if (!stores.has(id)) {
        const values = new Map();
        stores.set(id, {
          getString: key => values.get(key),
          set: (key, value) => values.set(key, String(value)),
          remove: key => values.delete(key),
          contains: key => values.has(key),
          clearAll: () => values.clear(),
        });
      }
      return stores.get(id);
    },
  };
});

// Firebase messaging: no native module in tests. Pushes are off (no token, no messages).
jest.mock('@react-native-firebase/messaging', () => ({
  getMessaging: jest.fn(() => ({})),
  getToken: jest.fn(async () => null),
  hasPermission: jest.fn(async () => 1),
  requestPermission: jest.fn(async () => 1),
  onMessage: jest.fn(() => () => {}),
  onNotificationOpenedApp: jest.fn(() => () => {}),
  onTokenRefresh: jest.fn(() => () => {}),
  getInitialNotification: jest.fn(async () => null),
  setBackgroundMessageHandler: jest.fn(),
}));

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const WebView = React.forwardRef((props, ref) => {
    React.useImperativeHandle(ref, () => ({ injectJavaScript: jest.fn() }));
    return React.createElement(View, { accessibilityLabel: 'PDF pages', onMessage: props.onMessage });
  });
  return { __esModule: true, WebView, default: WebView };
});
