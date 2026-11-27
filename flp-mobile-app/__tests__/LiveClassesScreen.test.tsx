import { fireEvent, screen } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { LiveClassesScreen } from '../src/screens/live/LiveClassesScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { liveClass } from './helpers/data';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

describe('LiveClassesScreen', () => {
  it('puts the live class first and groups the rest by day', async () => {
    const navigation = navigationStub();
    routeApi(api, {
      '/v1/live-classes?scope=upcoming': [
        liveClass({ id: 'a', title: 'Later class', startsAt: inHours(24 * 5), endsAt: inHours(24 * 5 + 1) }),
        liveClass({
          id: 'b',
          title: 'Happening now',
          status: 'live',
          canJoin: true,
          startsAt: inHours(-0.2),
          endsAt: inHours(0.8),
        }),
      ],
      '/v1/live-classes?scope=past': [],
    });
    await renderWithQuery(<LiveClassesScreen {...screenProps(undefined, navigation)} />);

    expect(await screen.findByText('Live now')).toBeOnTheScreen();
    expect(screen.getByText('Happening now')).toBeOnTheScreen();
    expect(screen.getByText('Later class')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Happening now' }));

    expect(navigation.navigate).toHaveBeenCalledWith('LiveClass', { id: 'b' });
  });

  it('switches to past classes', async () => {
    routeApi(api, {
      '/v1/live-classes?scope=upcoming': [],
      '/v1/live-classes?scope=past': [
        liveClass({ title: 'Last week', status: 'ended', startsAt: inHours(-24 * 7), endsAt: inHours(-24 * 7 + 1) }),
      ],
    });
    await renderWithQuery(<LiveClassesScreen {...screenProps(undefined, navigationStub())} />);

    expect(await screen.findByText('No live classes scheduled')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: 'Past' }));

    expect(await screen.findByText('Last week')).toBeOnTheScreen();
  });

  it('offers a retry when classes fail to load', async () => {
    routeApi(api, { '/v1/live-classes?scope=upcoming': new Error('offline') });
    await renderWithQuery(<LiveClassesScreen {...screenProps(undefined, navigationStub())} />);

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  });
});
