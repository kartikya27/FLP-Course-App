import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../lib/api-error';
import { formatPhone } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { AuthStackParamList } from '../../navigation/types';
import { useSession } from '../../state/session';
import { Button } from '../../ui/Button';
import { OtpInput } from '../../ui/OtpInput';
import { colors } from '../../ui/theme';
import { AuthLayout, AuthNote } from './AuthLayout';

const RESEND_SECONDS = 30;
const CODE_LENGTH = 6;

type Props = NativeStackScreenProps<AuthStackParamList, 'Otp'>;

const clock = (s: number) => `0:${String(s).padStart(2, '0')}`;

export function OtpScreen({ route, navigation }: Props) {
  const { phone } = route.params;
  const refreshProfile = useSession(s => s.refreshProfile);
  const demoOtp = useSession(s => s.demoOtp);
  const demoLogin = useSession(s => s.demoLogin);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_SECONDS);
  // Guards against a second verify while one is running (auto-submit, then a tap on Verify).
  const inFlight = useRef(false);
  // Set once a code is accepted; the session then moves the student on from this screen.
  const accepted = useRef(false);

  useEffect(() => {
    const id = setInterval(() => setCooldown(s => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, []);

  async function verify(entered: string = code) {
    if (inFlight.current || accepted.current || entered.length !== CODE_LENGTH) return;
    inFlight.current = true;
    setError(null);
    setVerifying(true);
    try {
      if (demoOtp) {
        try {
          await demoLogin(phone, entered);
          accepted.current = true;
        } catch (err) {
          setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
        }
        return;
      }
      try {
        const { error: verifyError } = await supabase.auth.verifyOtp({ phone, token: entered, type: 'sms' });
        if (verifyError) {
          setError('Wrong or expired code. Please try again.');
          return;
        }
      } catch {
        setError('Something went wrong. Please try again.');
        return;
      }
      accepted.current = true;
      // This phone becomes the student's one phone (any other is signed out), then the profile
      // loads. The code is used up now: if either fails, the session store shows a retry screen
      // instead of sending the student back here for another SMS.
      await useSession.getState().claimDevice().catch(() => {});
      await refreshProfile();
    } finally {
      inFlight.current = false;
      setVerifying(false);
    }
  }

  async function resend() {
    setCooldown(RESEND_SECONDS);
    setError(null);
    setCode('');
    if (demoOtp) return;
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({ phone });
      if (otpError) setError('Could not resend the OTP. Please try again.');
    } catch {
      setError('Could not resend the OTP. Please try again.');
    }
  }

  return (
    <AuthLayout
      compact
      onBack={() => navigation.goBack()}
      heroTitle="Almost there"
      heroSubtitle="Check your messages for the code."
      title="Enter the code"
      subtitle={
        <View style={styles.sentRow}>
          <Text style={styles.sentText}>Sent to </Text>
          <Text style={styles.phone}>{formatPhone(phone)}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change number"
            onPress={() => navigation.goBack()}
            hitSlop={8}
          >
            <Text style={styles.link}> Change</Text>
          </Pressable>
        </View>
      }
    >
      {demoOtp ? <AuthNote>Demo mode: no SMS is sent.</AuthNote> : null}
      <OtpInput
        value={code}
        onChange={next => {
          setCode(next);
          if (error) setError(null);
        }}
        onComplete={verify}
        error={Boolean(error)}
        disabled={verifying}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button
        title="Verify"
        onPress={() => verify()}
        disabled={code.length !== CODE_LENGTH}
        loading={verifying}
        style={styles.verify}
      />
      <View style={styles.resendRow}>
        <Text style={styles.muted}>Didn't get it?</Text>
        <Button title="Resend OTP" variant="ghost" size="sm" onPress={resend} disabled={cooldown > 0} />
        {cooldown > 0 ? <Text style={styles.muted}>in {clock(cooldown)}</Text> : null}
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  sentRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  sentText: { fontSize: 15, color: colors.textSecondary },
  phone: { fontSize: 15, fontWeight: '700', color: colors.text },
  link: { fontSize: 15, fontWeight: '700', color: colors.primary },
  error: { color: colors.danger, fontSize: 14, fontWeight: '600', marginTop: 12 },
  verify: { marginTop: 24 },
  resendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 14, gap: 2 },
  muted: { fontSize: 14, color: colors.muted },
});
