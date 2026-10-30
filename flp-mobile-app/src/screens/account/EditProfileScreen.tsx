import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useUpdateProfile } from '../../api/hooks';
import { ApiError } from '../../lib/api-error';
import type { AppScreenProps } from '../../navigation/types';
import { useSession } from '../../state/session';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { colors } from '../../ui/theme';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function EditProfileScreen({ navigation }: AppScreenProps<'EditProfile'>) {
  const profile = useSession(s => s.profile);
  const update = useUpdateProfile();
  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [errors, setErrors] = useState<{ fullName?: string; email?: string }>({});

  const save = () => {
    const name = fullName.trim();
    const mail = email.trim();
    const next: typeof errors = {};
    if (name.length < 2) next.fullName = 'Enter your full name';
    if (mail && !EMAIL_RE.test(mail)) next.email = 'Enter a valid email or leave it empty';
    setErrors(next);
    if (next.fullName || next.email) return;
    update.mutate({ fullName: name, email: mail || null }, { onSuccess: () => navigation.goBack() });
  };

  return (
    <Screen scroll edges={['bottom']}>
      <TextField label="Full name" value={fullName} onChangeText={setFullName} maxLength={80} error={errors.fullName} />
      <TextField
        label="Email (optional)"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        error={errors.email}
      />
      {update.isError ? (
        <Text style={styles.error}>
          {update.error instanceof ApiError ? update.error.message : 'Could not save. Please try again.'}
        </Text>
      ) : null}
      <Button title="Save" onPress={save} loading={update.isPending} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.danger, fontSize: 14 },
});
