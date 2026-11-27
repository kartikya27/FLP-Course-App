import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { notificationTarget } from '../src/lib/notification-target';
import { PhoneScreen } from '../src/screens/auth/PhoneScreen';
import { NotificationsScreen } from '../src/screens/notifications/NotificationsScreen';
import { useSession } from '../src/state/session';
import { toBase64 } from '../src/ui/PdfViewer';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
jest.mock('../src/lib/supabase', () => ({
  supabase: { auth: { signOut: jest.fn().mockResolvedValue({ error: null }), signInWithOtp: jest.fn() } },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(effect, [effect]);
  },
}));

const api = apiFetch as jest.Mock;

const batchNote = {
  id: 'n1',
  kind: 'batch_message',
  title: 'Evening Batch: new announcement',
  body: 'Notes are up',
  data: { screen: 'Batch', batchId: 'b1' },
  isRead: false,
  createdAt: new Date().toISOString(),
};

describe('NotificationsScreen', () => {
  beforeEach(() => api.mockReset());

  it('lists notifications, marks them read, and opens the batch of a batch message', async () => {
    let readBody = '';
    routeApi(api, {
      '/v1/notifications': [batchNote],
      'POST /v1/notifications/read': (init?: RequestInit) => {
        readBody = init!.body as string;
        return undefined;
      },
    });
    const navigation = navigationStub();
    await renderWithQuery(<NotificationsScreen {...screenProps(undefined, navigation)} />);

    await fireEvent.press(await screen.findByLabelText('Unread. Evening Batch: new announcement. Notes are up'));

    expect(navigation.navigate).toHaveBeenCalledWith('Batch', { id: 'b1' });
    await waitFor(() => expect(JSON.parse(readBody)).toEqual({}));
  });

  it('says so when there are none', async () => {
    routeApi(api, { '/v1/notifications': [] });
    await renderWithQuery(<NotificationsScreen {...screenProps(undefined)} />);

    expect(await screen.findByText('No notifications yet')).toBeOnTheScreen();
  });
});

describe('notificationTarget', () => {
  it('maps the data the API attaches to app screens', () => {
    expect(notificationTarget({ screen: 'LiveClass', liveClassId: 'c1' })).toEqual(['LiveClass', { id: 'c1' }]);
    expect(notificationTarget({ screen: 'Doubt', doubtId: 'd1', courseId: 'k1' })).toEqual(['Doubt', { id: 'd1', courseId: 'k1' }]);
    expect(notificationTarget({ screen: 'CoursePlayer', slug: 'start' })).toEqual(['CoursePlayer', { slug: 'start' }]);
    expect(notificationTarget({})).toBeNull();
    expect(notificationTarget({ screen: 'Batch' })).toBeNull();
  });
});

describe('signed in on another phone', () => {
  beforeEach(() => api.mockReset());

  it('signs this phone out and says why on the login screen', async () => {
    useSession.setState({ status: 'ready', profile: makeProfile(), signOutReason: null });

    await useSession.getState().sessionReplaced('You were signed out because your account was signed in on another phone.');

    expect(useSession.getState()).toMatchObject({ status: 'signedOut', profile: null });
    const props = { navigation: { navigate: jest.fn() }, route: { key: 'Phone', name: 'Phone', params: undefined } } as unknown as React.ComponentProps<
      typeof PhoneScreen
    >;
    await render(<PhoneScreen {...props} />);
    expect(screen.getByText('You were signed out because your account was signed in on another phone.')).toBeOnTheScreen();
  });

  it('registers this phone when the student signs in', async () => {
    const profile = makeProfile();
    routeApi(api, {
      'POST /v1/auth/demo-otp': { accessToken: 'token', profile },
      'POST /v1/me/device-session': { sessionId: '5f0c3c1e-1111-4111-8111-111111111111', userId: profile.id },
    });

    await useSession.getState().demoLogin('+919876543210', '123456');

    const registered = api.mock.calls.find(([path, init]) => path === '/v1/me/device-session' && init?.method === 'POST');
    expect(JSON.parse(registered![1].body)).toMatchObject({ deviceId: expect.any(String), platform: expect.any(String) });
    expect(useSession.getState().status).toBe('ready');
  });
});

describe('toBase64', () => {
  it('encodes the PDF bytes for the viewer', () => {
    const cases: Array<[string, string]> = [
      ['a', 'YQ=='],
      ['ab', 'YWI='],
      ['abc', 'YWJj'],
      ['%PDF-1.4', 'JVBERi0xLjQ='],
    ];
    for (const [text, expected] of cases) {
      const bytes = Uint8Array.from(text, ch => ch.charCodeAt(0));
      expect(toBase64(bytes.buffer)).toBe(expected);
    }
  });
});
