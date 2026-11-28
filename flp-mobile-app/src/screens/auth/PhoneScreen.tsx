import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Smartphone } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { ApiError } from '../../lib/api-error';
import { normalizeIndianPhone } from '../../lib/phone';
import { supabase } from '../../lib/supabase';
import type { AuthStackParamList } from '../../navigation/types';
import { useSession } from '../../state/session';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { colors } from '../../ui/theme';
import { AuthLayout, AuthNote } from './AuthLayout';

type Props = NativeStackScreenProps<AuthStackParamList, 'Phone'>;

// Digits and spaces only (a leading + is kept for numbers pasted as +91…).
const cleanPhoneInput = (text: string) => text.replace(/(?!^\+)[^\d ]/g, '');

export function PhoneScreen({ navigation }: Props) {
  const demoOtp = useSession(state => state.demoOtp);
  const apiOtp = useSession(state => state.apiOtp);
  const otpChannels = useSession(state => state.otpChannels);
  const sendLoginCode = useSession(state => state.sendLoginCode);
  // e.g. "You were signed out because your account was signed in on another phone."
  const signOutReason = useSession(state => state.signOutReason);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function sendOtp() {
    if (sending) return;
    const phone = normalizeIndianPhone(input);
    if (!phone) {
      setError('Enter a valid 10-digit mobile number');
      return;
    }
    setError(null);
    if (apiOtp) {
      setSending(true);
      try {
        const sent = await sendLoginCode(phone);
        navigation.navigate('Otp', { phone, channel: sent.channel, resendInSeconds: sent.resendInSeconds });
      } catch (err) {
        setError(
          err instanceof ApiError && err.status !== 0 ? err.message : 'Could not send the OTP. Please try again.',
        );
      } finally {
        setSending(false);
      }
      return;
    }
    if (demoOtp) {
      navigation.navigate('Otp', { phone });
      return;
    }
    setSending(true);
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({ phone });
      if (otpError) {
        setError('Could not send the OTP. Please try again.');
        return;
      }
      navigation.navigate('Otp', { phone });
    } catch {
      setError('Could not send the OTP. Please try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <AuthLayout
      heroTitle="Learn skills that grow your income"
      heroSubtitle="Courses, live batches and a teacher who answers your doubts."
      title="Enter your mobile number"
      subtitle={
        <Text style={styles.subtitle}>
          {apiOtp && otpChannels[0] === 'whatsapp'
            ? "We'll send a 6-digit OTP on WhatsApp to verify it."
            : "We'll send a 6-digit OTP to verify it."}
        </Text>
      }
    >
      {signOutReason ? <AuthNote tone="error">{signOutReason}</AuthNote> : null}
      <TextField
        label="Mobile number"
        icon={Smartphone}
        prefix="+91"
        placeholder="98765 43210"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        returnKeyType="done"
        maxLength={16}
        value={input}
        onChangeText={text => {
          setInput(cleanPhoneInput(text));
          if (error) setError(null);
        }}
        onSubmitEditing={sendOtp}
        error={error}
      />
      {demoOtp ? (
        <AuthNote>
          {apiOtp && otpChannels.length > 0
            ? 'Test mode: the demo code also works.'
            : 'Demo mode: any 10-digit mobile number works and no SMS is sent.'}
        </AuthNote>
      ) : null}
      <Button title="Send OTP" onPress={sendOtp} loading={sending} />
      <Text style={styles.terms}>By continuing, you agree to FLP Worldwide's terms of use and privacy policy.</Text>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  subtitle: { fontSize: 15, color: colors.textSecondary, lineHeight: 21 },
  terms: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 18, lineHeight: 17 },
});
