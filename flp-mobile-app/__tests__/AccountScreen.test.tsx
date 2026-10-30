import { fireEvent, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { AccountScreen } from '../src/screens/account/AccountScreen';
import { useSession } from '../src/state/session';
import { navigationStub, renderWithQuery, screenProps } from './helpers/api';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/api', () => ({ apiFetch: jest.fn() }));

describe('AccountScreen', () => {
  it('shows the profile and opens edit and purchase history', async () => {
    useSession.setState({ profile: makeProfile({ fullName: 'Asha Verma', phone: '+919876543210' }) });
    const navigation = navigationStub();
    await renderWithQuery(<AccountScreen {...screenProps(undefined, navigation)} />);

    expect(screen.getByText('Asha Verma')).toBeOnTheScreen();
    expect(screen.getByText('+91 98765 43210')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Edit profile' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Purchase history' }));

    expect(navigation.navigate).toHaveBeenCalledWith('EditProfile');
    expect(navigation.navigate).toHaveBeenCalledWith('Orders');
  });

  it('asks before logging out', async () => {
    const signOut = jest.fn().mockResolvedValue(undefined);
    useSession.setState({ profile: makeProfile(), signOut });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderWithQuery(<AccountScreen {...screenProps(undefined, navigationStub())} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Log out' }));
    const buttons = alert.mock.calls[0]![2]!;
    buttons.find(b => b.text === 'Log out')!.onPress!();

    expect(signOut).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });
});
