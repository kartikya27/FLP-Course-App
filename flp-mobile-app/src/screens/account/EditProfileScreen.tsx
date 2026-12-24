import { Mail, Smartphone, User } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import { useUpdateProfile } from '../../api/hooks';
import { ApiError } from '../../lib/api-error';
import { formatPhone } from '../../lib/format';
import { useConfirmLeave } from '../../lib/useConfirmLeave';
import type { AppScreenProps } from '../../navigation/types';
import { useSession } from '../../state/session';
import { Avatar } from '../../ui/Avatar';
import { BottomBar } from '../../ui/BottomBar';
import { Button } from '../../ui/Button';
import { KeyboardView } from '../../ui/KeyboardView';
import { TextField } from '../../ui/TextField';
import { colors, radius } from '../../ui/theme';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function EditProfileScreen({ navigation }: AppScreenProps<'EditProfile'>) {
  const profile = useSession(s => s.profile);
  const update = useUpdateProfile();
  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [errors, setErrors] = useState<{ fullName?: string; email?: string }>({});
  const emailInput = useRef<TextInputInstance>(null);

  const dirty = fullName.trim() !== (profile?.fullName ?? '') || email.trim() !== (profile?.email ?? '');
  const allowLeave = useConfirmLeave(navigation, dirty && !update.isPending, {
    title: 'Discard changes?',
    message: "Your changes haven't been saved.",
  });

  const save = () => {
    if (!dirty || update.isPending) return;
    const name = fullName.trim();
    const mail = email.trim();
    const next: typeof errors = {};
    if (name.length < 2) next.fullName = 'Enter your full name';
    if (mail && !EMAIL_RE.test(mail)) next.email = 'Enter a valid email or leave it empty';
    setErrors(next);
    if (next.fullName || next.email) return;
    update.mutate(
      { fullName: name, email: mail || null },
      {
        onSuccess: () => {
          allowLeave();
          navigation.goBack();
        },
      },
    );
  };

  return (
    <KeyboardView style={styles.fill}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.avatarBlock}>
          <View style={styles.avatarRing}>
            <Avatar name={fullName.trim() || profile?.fullName || null} size={84} />
          </View>
          <Text style={styles.avatarHint}>Your initials are shown to your teacher and classmates.</Text>
        </View>

        <TextField
          label="Full name"
          icon={User}
          value={fullName}
          onChangeText={text => {
            setFullName(text);
            if (errors.fullName) setErrors(e => ({ ...e, fullName: undefined }));
          }}
          maxLength={80}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => emailInput.current?.focus()}
          error={errors.fullName}
        />
        <TextField
          inputRef={emailInput}
          label="Email (optional)"
          icon={Mail}
          placeholder="you@example.com"
          value={email}
          onChangeText={text => {
            setEmail(text);
            if (errors.email) setErrors(e => ({ ...e, email: undefined }));
          }}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="done"
          onSubmitEditing={save}
          error={errors.email}
          hint="For receipts and course updates."
        />
        <TextField
          label="Mobile number"
          icon={Smartphone}
          value={formatPhone(profile?.phone)}
          editable={false}
          hint="Your mobile number is how you log in. To change it, contact FLP support."
        />

        {update.isError ? (
          <View accessibilityRole="alert" style={styles.error}>
            <Text style={styles.errorText}>
              {update.error instanceof ApiError ? update.error.message : 'Could not save. Please try again.'}
            </Text>
          </View>
        ) : null}
      </ScrollView>
      <BottomBar>
        <Button
          title="Save changes"
          onPress={save}
          disabled={!dirty}
          loading={update.isPending}
          style={styles.button}
        />
      </BottomBar>
    </KeyboardView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface },
  content: { padding: 20 },
  avatarBlock: { alignItems: 'center', marginBottom: 22, gap: 10 },
  avatarRing: { padding: 4, borderRadius: 50, borderWidth: 2, borderColor: colors.primarySoft },
  avatarHint: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  error: { padding: 12, borderRadius: radius.md, backgroundColor: colors.dangerSoft },
  errorText: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  button: { marginTop: 0 },
});
