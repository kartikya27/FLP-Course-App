import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { errorText } from '../api/client';
import { useSend } from '../api/hooks';
import { useSession } from '../state/session';
import { Button } from '../ui/Button';
import { Section } from '../ui/form';
import { Notice } from '../ui/Notice';
import { Page } from '../ui/Page';
import { TextField } from '../ui/TextField';
import { toast } from '../ui/toast';

export function ChangePasswordScreen() {
  const navigation = useNavigation();
  const send = useSend<{ access_token: string } | undefined>('PUT', 'me');
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const save = async () => {
    if (password.length < 8) {
      setProblem('The new password needs at least 8 characters.');
      return;
    }
    setProblem(null);
    try {
      const answer = await send.mutateAsync({
        path: '/me/password',
        body: { current_password: current, password, password_confirmation: password },
      });
      // The new password ends all old logins, so this phone gets a new one.
      if (answer.data?.access_token) useSession.getState().setToken(answer.data.access_token);
      toast(answer.message ?? 'Saved');
      navigation.goBack();
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  return (
    <Page bottomInset>
      <Section title="Choose a new password" hint="At least 8 characters. Other phones have to log in again.">
        <TextField
          label="Current password"
          value={current}
          onChangeText={setCurrent}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
        />
        <TextField
          label="New password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
        />
        {problem ? <Notice kind="error" text={problem} /> : null}
        <Button title="Save" onPress={save} loading={send.isPending} disabled={!current || !password} />
      </Section>
    </Page>
  );
}
