import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { apiFetch } from '../src/lib/api';
import { EditProfileScreen } from '../src/screens/account/EditProfileScreen';
import { useSession } from '../src/state/session';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;

describe('EditProfileScreen', () => {
  let navigation: ReturnType<typeof navigationStub>;

  beforeEach(() => {
    navigation = navigationStub();
    api.mockReset();
    useSession.setState({ status: 'ready', profile: makeProfile({ fullName: 'Asha Verma', email: null }) });
  });

  async function show() {
    await renderWithQuery(<EditProfileScreen {...screenProps(undefined, navigation)} />);
  }

  it('keeps Save disabled until something changes, and shows the phone as read-only', async () => {
    await show();

    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(screen.getByLabelText('Mobile number').props.editable).toBe(false);
    expect(screen.getByLabelText('Mobile number').props.value).toBe('+91 98765 43210');

    await fireEvent.changeText(screen.getByLabelText('Full name'), 'Asha V');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('saves the trimmed details and goes back without asking', async () => {
    let body = '';
    routeApi(api, {
      'PATCH /v1/me': (init?: RequestInit) => {
        body = init!.body as string;
        return makeProfile({ fullName: 'Asha Verma', email: 'asha@example.com' });
      },
    });
    await show();

    await fireEvent.changeText(screen.getByLabelText('Email (optional)'), ' asha@example.com ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(JSON.parse(body)).toEqual({ fullName: 'Asha Verma', email: 'asha@example.com' });
    expect(useSession.getState().profile?.email).toBe('asha@example.com');
    expect(navigation.emit('beforeRemove')).toBe(false);
  });

  it('checks the email before saving', async () => {
    await show();

    await fireEvent.changeText(screen.getByLabelText('Email (optional)'), 'asha@');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    expect(screen.getByText('Enter a valid email or leave it empty')).toBeOnTheScreen();
    expect(api).not.toHaveBeenCalled();
  });

  it('asks before throwing away unsaved changes', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await show();

    expect(navigation.emit('beforeRemove')).toBe(false);
    await fireEvent.changeText(screen.getByLabelText('Full name'), 'Someone Else');
    expect(navigation.emit('beforeRemove')).toBe(true);

    const buttons = alert.mock.calls[0]![2]!;
    buttons.find(b => b.text === 'Discard')!.onPress!();
    expect(navigation.dispatch).toHaveBeenCalledWith({ type: 'GO_BACK' });
    alert.mockRestore();
  });
});
