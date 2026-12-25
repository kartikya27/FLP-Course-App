import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { focusManager } from '@tanstack/react-query';
import { Alert, NativeModules, PermissionsAndroid } from 'react-native';
import App from '../src/App';
import { useSession } from '../src/state/session';
import { attendance, fakeServer, me } from './helpers';

const AT_OFFICE = { latitude: 28.6139, longitude: 77.209, accuracy: 12, mocked: false };
const ADMIN = me({ name: 'Admin', marks_attendance: false, access: { '*': 'rw' } });
const profile = {
  body: { data: { name: 'Asha Rao', email: 'asha@alpha.in', phone: '', address: '', role: 'Receptionist' } },
};

const allow = (fine: string, coarse = fine) =>
  jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
    [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]: fine,
    [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]: coarse,
  } as any);

const open = async () => {
  await render(<App />);
};

beforeEach(async () => {
  NativeModules.FlpLocation.current.mockReset().mockResolvedValue(AT_OFFICE);
  allow('granted');
  useSession.setState({ status: 'loading', token: null, notice: null });
});

// Also empties what the app has loaded
afterEach(() => act(async () => useSession.getState().end()));

const loggedIn = () => useSession.getState().setToken('t');

test('staff log in, and only get their attendance and profile', async () => {
  useSession.getState().end();
  const server = fakeServer({
    'POST /login': () => ({ body: { data: { access_token: 't' } } }),
    'GET /me': () => ({ body: { data: me() } }),
    'GET /me/attendance': () => ({ body: { data: attendance() } }),
    'GET /me/profile': () => profile,
  });
  await open();
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText('Email'), ' asha@alpha.in');
  await user.type(screen.getByLabelText('Password'), 'secret');
  await user.press(screen.getByRole('button', { name: 'Log in' }));

  expect(await screen.findByRole('button', { name: 'Mark attendance' })).toBeOnTheScreen();
  expect(server.calls[0].body).toEqual({ email: 'asha@alpha.in', password: 'secret' });
  expect(screen.queryByText('Check-ins')).toBeNull();
  expect(screen.queryByText('Settings')).toBeNull();
});

test('marking sends the position of the phone', async () => {
  loggedIn();
  let marked = false;
  const day = {
    date: '2026-12-24',
    status: 'P',
    check_in_at: '2026-12-24T03:35:00Z',
    check_out_at: null,
    place: 'Office',
  };
  const server = fakeServer({
    'GET /me': () => ({ body: { data: me() } }),
    'GET /me/attendance': () => ({ body: { data: attendance(marked ? ({ today: day, records: [day] } as any) : {}) } }),
    'POST /me/attendance/check-in': () => {
      marked = true;
      return { status: 201, body: { message: 'Attendance marked: Present.', data: day } };
    },
  });
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: 'Mark attendance' }));

  expect(await screen.findByRole('button', { name: 'Check out' })).toBeOnTheScreen();
  expect(server.calls.find(c => c.key.startsWith('POST'))?.body).toEqual(AT_OFFICE);
});

test('on the office network the location is only asked for when needed', async () => {
  loggedIn();
  const bodies: any[] = [];
  fakeServer({
    'GET /me': () => ({ body: { data: me() } }),
    'GET /me/attendance': () => ({ body: { data: attendance({ networks: ['Office Wi-Fi'] }) } }),
    'POST /me/attendance/check-in': ({ body }) => {
      bodies.push(body);
      return body.latitude
        ? { status: 422, body: { code: 'FAKE_LOCATION', message: 'Your phone is using a fake location app.' } }
        : { status: 422, body: { code: 'LOCATION_REQUIRED', message: 'Allow your location' } };
    },
  });
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: 'Mark attendance' }));

  expect(await screen.findByText(/fake location app/)).toBeOnTheScreen();
  expect(bodies).toEqual([{}, AT_OFFICE]);
});

test('without the precise location nothing is sent, and the settings are offered', async () => {
  loggedIn();
  allow('denied', 'granted');
  const server = fakeServer({
    'GET /me': () => ({ body: { data: me() } }),
    'GET /me/attendance': () => ({ body: { data: attendance() } }),
  });
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: 'Mark attendance' }));

  expect(await screen.findByText(/Allow the precise location/)).toBeOnTheScreen();
  expect(screen.getByText('Open app settings')).toBeOnTheScreen();
  expect(server.calls.some(c => c.key.startsWith('POST'))).toBe(false);
});

test('an admin marks a check-in as fake after a question', async () => {
  loggedIn();
  const checkIn = {
    id: 7,
    status: 'P',
    check_in_via: 'location',
    check_in_place: 'Office',
    check_in_distance: 12,
    check_in_accuracy: 20,
    check_in_latitude: 28.6,
    check_in_longitude: 77.2,
    verification: 'pending',
    check_in_at: '2026-12-24T03:35:00Z',
    check_out_at: null,
  };
  const staff = [{ user_id: 2, name: 'Asha Rao', designation: 'Receptionist', phone: '98765', attendance: checkIn }];
  const server = fakeServer({
    'GET /me': () => ({ body: { data: ADMIN } }),
    'GET /staff-check-ins': () => ({
      body: { data: { date: '2026-12-24', is_day_off: false, is_enabled: true, staff } },
    }),
    'PUT /staff-check-ins/7': () => ({ body: { message: 'Marked as fake.', data: {} } }),
  });
  const question = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: 'Fake' }));

  expect(server.count('PUT /staff-check-ins/7')).toBe(0);
  await act(async () => question.mock.calls[0][2]?.[1].onPress?.());
  expect(server.calls.find(c => c.key.startsWith('PUT'))?.body).toEqual({ verification: 'rejected' });
  expect(screen.getByText('Settings')).toBeOnTheScreen();
  expect(screen.queryByText('Attendance')).toBeNull();
});

test('new rights show the new tabs while the app is open', async () => {
  loggedIn();
  let current = me();
  fakeServer({
    'GET /me': () => ({ body: { data: current } }),
    'GET /me/attendance': () => ({ body: { data: attendance() } }),
    'GET /staff-check-ins': () => ({
      body: { data: { date: '2026-12-24', is_day_off: false, is_enabled: true, staff: [] } },
    }),
  });
  await open();
  await screen.findByRole('button', { name: 'Mark attendance' });

  current = ADMIN;
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });

  expect(await screen.findByText('Check-ins')).toBeOnTheScreen();
  expect(screen.queryByText('My attendance')).toBeNull();
});
