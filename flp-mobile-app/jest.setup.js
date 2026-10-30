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
  const Video = React.forwardRef((props, ref) => {
    React.useImperativeHandle(ref, () => ({ seek: jest.fn() }));
    return React.createElement(View, { accessibilityLabel: 'Video player' });
  });
  return { __esModule: true, default: Video };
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
