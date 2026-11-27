import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { apiFetch } from '../src/lib/api';
import { ApiError } from '../src/lib/api-error';
import { LiveClassScreen } from '../src/screens/live/LiveClassScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { liveClass } from './helpers/data';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;

describe('LiveClassScreen', () => {
  let navigation: ReturnType<typeof navigationStub>;

  beforeEach(() => {
    navigation = navigationStub();
  });

  async function show(data = liveClass(), extra: Record<string, unknown> = {}) {
    routeApi(api, { '/v1/live-classes/live-1': data, ...extra });
    await renderWithQuery(<LiveClassScreen {...screenProps({ id: 'live-1' }, navigation)} />);
    await screen.findByText(data.title);
  }

  it('keeps Join disabled until the join window opens', async () => {
    await show();

    expect(screen.getByRole('button', { name: 'Join class' })).toBeDisabled();
    expect(screen.getByText('Joining opens 10 minutes before the class.')).toBeOnTheScreen();
  });

  it('explains when live classes are not connected to Zoom yet', async () => {
    await show(liveClass({ status: 'live', canJoin: true }), {
      'POST /v1/live-classes/live-1/join': new ApiError(503, 'LIVE_NOT_CONFIGURED', "Live classes aren't connected to Zoom yet"),
    });

    expect(screen.getByText('LIVE NOW')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Join class' }));

    expect(await screen.findByText("Live classes aren't connected to Zoom yet")).toBeOnTheScreen();
  });

  it('sells a standalone class to a student without access', async () => {
    await show(liveClass({ course: null, hasAccess: false, pricePaise: 49900, title: 'Goal-setting masterclass' }));

    await fireEvent.press(screen.getByRole('button', { name: 'Book for ₹499' }));

    expect(navigation.navigate).toHaveBeenCalledWith('Checkout', {
      kind: 'live',
      liveClassId: 'live-1',
      title: 'Goal-setting masterclass',
      pricePaise: 49900,
    });
  });

  it('points a student without access to the course that includes the class', async () => {
    await show(liveClass({ hasAccess: false }));

    await fireEvent.press(screen.getByRole('button', { name: 'View course' }));

    expect(navigation.navigate).toHaveBeenCalledWith('CourseDetail', { slug: 'start-your-home-business' });
  });

  it('opens the class in Zoom when the in-app room is not available', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await show(liveClass({ status: 'live', canJoin: true }), {
      'POST /v1/live-classes/live-1/join': {
        meetingNumber: '42',
        passcode: 'p',
        signature: null,
        sdkKey: null,
        joinUrl: 'https://zoom.us/j/42?pwd=p',
        displayName: 'Asha Verma',
        endsAt: '2026-10-29T15:00:00.000Z',
      },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Join class' }));

    await waitFor(() => expect(open).toHaveBeenCalledWith('https://zoom.us/j/42?pwd=p'));
    open.mockRestore();
  });

  it('lists the class recording to watch afterwards', async () => {
    await show({
      ...liveClass({ status: 'ended', title: 'Class 1: Choosing what to sell' }),
      recordings: [{ id: 'rec-1', startedAt: '2026-10-29T14:00:00.000Z', durationSeconds: 3480 }],
    } as never);

    await fireEvent.press(screen.getByRole('button', { name: /Watch recording/ }));

    expect(navigation.navigate).toHaveBeenCalledWith('Recording', { id: 'rec-1', title: 'Class 1: Choosing what to sell' });
  });
});
