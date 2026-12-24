import { fireEvent, screen } from '@testing-library/react-native';
import type { Order } from '../src/api/types';
import { apiFetch } from '../src/lib/api';
import { OrdersScreen } from '../src/screens/account/OrdersScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 'a1b2c3d4-0000-4000-8000-000000000001',
    itemType: 'course',
    itemTitle: 'Start Your Home Business',
    amountPaise: 199900,
    currency: 'INR',
    status: 'paid',
    createdAt: '2026-11-20T09:00:00.000Z',
    paidAt: '2026-11-20T09:01:00.000Z',
    ...overrides,
  };
}

describe('OrdersScreen', () => {
  it('lists orders with their status and the total paid', async () => {
    routeApi(api, {
      '/v1/my/orders': [
        order(),
        order({ id: 'o2', itemType: 'live_class', itemTitle: 'Reels workshop', amountPaise: 49900 }),
        order({ id: 'o3', itemTitle: 'Nutrition Basics', status: 'failed', paidAt: null }),
      ],
    });
    await renderWithQuery(<OrdersScreen {...screenProps(undefined, navigationStub())} />);

    expect(await screen.findByText('Reels workshop')).toBeOnTheScreen();
    expect(screen.getByText('₹2,498')).toBeOnTheScreen();
    expect(screen.getByText('2 paid orders')).toBeOnTheScreen();
    expect(screen.getByText('FAILED')).toBeOnTheScreen();
    expect(screen.getByText('Order #A1B2C3D4')).toBeOnTheScreen();
  });

  it('invites a student with no orders to browse courses', async () => {
    const navigation = navigationStub();
    routeApi(api, { '/v1/my/orders': [] });
    await renderWithQuery(<OrdersScreen {...screenProps(undefined, navigation)} />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Browse courses' }));

    expect(navigation.navigate).toHaveBeenCalledWith('Courses', undefined);
  });

  it('points to help for payment problems', async () => {
    const navigation = navigationStub();
    routeApi(api, { '/v1/my/orders': [order()] });
    await renderWithQuery(<OrdersScreen {...screenProps(undefined, navigation)} />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Get help with a payment' }));

    expect(navigation.navigate).toHaveBeenCalledWith('Help');
  });

  it('offers a retry when orders fail to load', async () => {
    routeApi(api, { '/v1/my/orders': new Error('offline') });
    await renderWithQuery(<OrdersScreen {...screenProps(undefined, navigationStub())} />);

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  });
});
