import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { errorText, logOut } from '../api/client';
import { useMe, useProfile, useSend } from '../api/hooks';
import type { Profile } from '../api/types';
import { APP_VERSION } from '../config';
import type { StackParamList } from '../navigation/types';
import { Button } from '../ui/Button';
import { Section } from '../ui/form';
import { Notice } from '../ui/Notice';
import { Page } from '../ui/Page';
import { ErrorView, LoadingView } from '../ui/StateViews';
import { TextField } from '../ui/TextField';
import { toast } from '../ui/toast';
import { typography } from '../ui/theme';

export function ProfileScreen() {
  const { data, error, refetch } = useProfile();
  const { data: me } = useMe();
  const navigation = useNavigation<NavigationProp<StackParamList>>();

  const confirmLogOut = () =>
    Alert.alert('Log out?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: logOut },
    ]);

  if (!data) return error ? <ErrorView message={errorText(error)} onRetry={refetch} /> : <LoadingView />;

  return (
    <Page>
      <Section
        title={me?.institute?.name ?? 'My profile'}
        hint={[...new Set([data.role, data.designation, data.department].filter(Boolean))].join(' · ')}
      >
        <Form saved={data} />
      </Section>
      <Button title="Change password" variant="secondary" onPress={() => navigation.navigate('ChangePassword')} />
      <Button title="Log out" variant="danger" onPress={confirmLogOut} />
      <Text style={[typography.caption, styles.version]}>FLP Staff {APP_VERSION}</Text>
    </Page>
  );
}

// "+91 98765 43210" and "9876543210" are the same number.
const digits = (phone: string) => phone.replace(/\D/g, '').slice(-10);

function Form({ saved }: { saved: Profile }) {
  const send = useSend<Profile>('PUT', 'me', 'check-ins');
  const [email, setEmail] = useState(saved.email);
  const [values, setValues] = useState({ name: saved.name, phone: saved.phone ?? '', address: saved.address ?? '' });
  const [current, setCurrent] = useState({ email: saved.email, phone: saved.phone ?? '', password: '' });
  const [changed, setChanged] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const set = (change: Partial<typeof values>) => {
    setValues({ ...values, ...change });
    setChanged(true);
  };
  // Both can be used to log in, so changing one needs the password.
  const newLogin =
    email.trim().toLowerCase() !== current.email.toLowerCase() || digits(values.phone) !== digits(current.phone);

  const save = async () => {
    setProblem(null);
    try {
      const answer = await send.mutateAsync({
        path: '/me/profile',
        body: { ...values, email: email.trim(), current_password: newLogin ? current.password : null },
      });
      setCurrent({ email: answer.data.email, phone: answer.data.phone ?? '', password: '' });
      setChanged(false);
      toast(answer.message ?? 'Saved');
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  return (
    <>
      <TextField label="Name" value={values.name} onChangeText={name => set({ name })} autoComplete="name" />
      <TextField
        label="Mobile number"
        hint="For WhatsApp messages, and to log in with a WhatsApp code."
        value={values.phone}
        onChangeText={phone => set({ phone })}
        keyboardType="phone-pad"
        autoComplete="tel"
      />
      <TextField label="Address" value={values.address} onChangeText={address => set({ address })} />
      <TextField
        label="Email (login)"
        value={email}
        onChangeText={text => {
          setEmail(text);
          setChanged(true);
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {newLogin ? (
        <TextField
          label="Current password"
          hint="Needed to change your email or mobile number, because you can log in with them."
          value={current.password}
          onChangeText={password => setCurrent({ ...current, password })}
          secureTextEntry
          autoCapitalize="none"
        />
      ) : null}
      {problem ? <Notice kind="error" text={problem} /> : null}
      <Button title="Save" onPress={save} loading={send.isPending} disabled={!changed} />
    </>
  );
}

const styles = StyleSheet.create({ version: { textAlign: 'center' } });
