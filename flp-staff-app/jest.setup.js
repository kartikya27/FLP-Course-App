// app.test.tsx clears up itself, in the right order.
process.env.RNTL_SKIP_AUTO_CLEANUP = 'true';

/* eslint-env jest */
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

// Icons render as plain views.
jest.mock('lucide-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return new Proxy(
    { __esModule: true },
    { get: (target, name) => (name in target ? target[name] : () => React.createElement(View)) },
  );
});

// The phone's key store, in memory
jest.mock('react-native-keychain', () => {
  let saved = false;
  return {
    getGenericPassword: jest.fn(async () => saved),
    setGenericPassword: jest.fn(async (username, password) => {
      saved = { username, password };
    }),
    resetGenericPassword: jest.fn(async () => {
      saved = false;
    }),
  };
});

jest.mock('@react-native-community/datetimepicker', () => ({ DateTimePickerAndroid: { open: jest.fn() } }));
jest.mock('./src/ui/toast', () => ({ toast: jest.fn() }));

require('react-native').NativeModules.FlpLocation = { current: jest.fn() };
