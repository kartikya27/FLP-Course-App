import { Mail, User } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import { apiFetch, type ProfileDto } from '../../lib/api';
import { formatPhone } from '../../lib/format';
import { useSession } from '../../state/session';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { colors, radius } from '../../ui/theme';
import { AuthLayout, AuthNote } from './AuthLayout';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FormErrors {
  fullName?: string;
  email?: string;
  form?: string;
}

export function ProfileSetupScreen() {
  const profile = useSession(s => s.profile);
  const setProfile = useSession(s => s.setProfile);
  const signOut = useSession(s => s.signOut);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const emailInput = useRef<TextInputInstance>(null);

  async function save() {
    if (saving) return;
    const name = fullName.trim();
    const mail = email.trim();
    const next: FormErrors = {};
    if (name.length < 2) next.fullName = 'Enter your full name';
    if (mail && !EMAIL_RE.test(mail)) next.email = 'Enter a valid email or leave it empty';
    setErrors(next);
    if (next.fullName || next.email) return;

    setSaving(true);
    try {
      const saved = await apiFetch<ProfileDto>('/v1/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: name, email: mail || null }),
      });
      setProfile(saved);
    } catch {
      setErrors({ form: 'Could not save your details. Please try again.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthLayout
      compact
      heroTitle="Welcome to FLP Worldwide"
      heroSubtitle="One last step before you start learning."
      title="Tell us your name"
      subtitle={<Text style={styles.subtitle}>This is how your teacher and classmates will see you.</Text>}
    >
      {profile?.phone ? (
        <View style={styles.signedIn}>
          <View style={styles.signedInText}>
            <Text style={styles.signedInLabel}>Signed in as</Text>
            <Text style={styles.signedInPhone}>{formatPhone(profile.phone)}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Use another number" onPress={signOut} hitSlop={8}>
            <Text style={styles.link}>Use another number</Text>
          </Pressable>
        </View>
      ) : null}
      <TextField
        label="Full name"
        icon={User}
        placeholder="e.g. Asha Verma"
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        returnKeyType="next"
        submitBehavior="submit"
        maxLength={80}
        value={fullName}
        onChangeText={setFullName}
        onSubmitEditing={() => emailInput.current?.focus()}
        error={errors.fullName}
      />
      <TextField
        inputRef={emailInput}
        label="Email (optional)"
        icon={Mail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="done"
        value={email}
        onChangeText={setEmail}
        onSubmitEditing={save}
        error={errors.email}
        hint="For receipts and course updates."
      />
      {errors.form ? <AuthNote tone="error">{errors.form}</AuthNote> : null}
      <Button title="Continue" onPress={save} loading={saving} />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  subtitle: { fontSize: 15, color: colors.textSecondary, lineHeight: 21 },
  signedIn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    marginBottom: 18,
  },
  signedInText: { flex: 1 },
  signedInLabel: { fontSize: 12, color: colors.muted },
  signedInPhone: { fontSize: 15, fontWeight: '700', color: colors.text },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
});
