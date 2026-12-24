import { fireEvent, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { apiFetch } from '../src/lib/api';
import { APP_VERSION } from '../src/config/app';
import { AccountScreen } from '../src/screens/account/AccountScreen';
import { useSession } from '../src/state/session';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { batch, myCourse } from './helpers/data';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;

describe('AccountScreen', () => {
  let navigation: ReturnType<typeof navigationStub>;

  beforeEach(() => {
    navigation = navigationStub();
    routeApi(api, {
      '/v1/my/courses': [myCourse(), myCourse({ course: { ...myCourse().course, id: 'course-2' } })],
      '/v1/batches': [batch()],
    });
    useSession.setState({ profile: makeProfile({ fullName: 'Asha Verma', phone: '+919876543210' }) });
  });

  async function show() {
    await renderWithQuery(<AccountScreen {...screenProps(undefined, navigation)} />);
  }

  it('shows the profile and opens edit and purchase history', async () => {
    await show();

    expect(screen.getByText('Asha Verma')).toBeOnTheScreen();
    expect(screen.getByText('+91 98765 43210')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Edit profile' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Purchase history' }));

    expect(navigation.navigate).toHaveBeenCalledWith('EditProfile');
    expect(navigation.navigate).toHaveBeenCalledWith('Orders');
  });

  it('counts courses and batches, and opens them', async () => {
    await show();

    expect(await screen.findByLabelText('2 courses')).toBeOnTheScreen();
    expect(screen.getByLabelText('1 batch')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'My batches' }));
    await fireEvent.press(screen.getByRole('button', { name: 'My courses' }));

    expect(navigation.navigate).toHaveBeenCalledWith('Batches');
    expect(navigation.navigate).toHaveBeenCalledWith('MyCourses');
  });

  it('links to help, Q&A and about, and shows the app version', async () => {
    await show();

    await fireEvent.press(screen.getByRole('button', { name: 'Help & support' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Course Q&A' }));
    await fireEvent.press(screen.getByRole('button', { name: 'About FLP Worldwide' }));

    expect(navigation.navigate).toHaveBeenCalledWith('Help');
    expect(navigation.navigate).toHaveBeenCalledWith('DoubtsHome');
    expect(navigation.navigate).toHaveBeenCalledWith('About');
    expect(screen.getByText(`Version ${APP_VERSION}`)).toBeOnTheScreen();
  });

  it('asks before logging out, and Cancel keeps the student signed in', async () => {
    const signOut = jest.fn().mockResolvedValue(undefined);
    useSession.setState({ signOut });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await show();

    await fireEvent.press(screen.getByRole('button', { name: 'Log out' }));
    const buttons = alert.mock.calls[0]![2]!;
    expect(buttons.find(b => b.text === 'Cancel')!.style).toBe('cancel');
    expect(signOut).not.toHaveBeenCalled();
    buttons.find(b => b.text === 'Log out')!.onPress!();

    expect(signOut).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });
});
