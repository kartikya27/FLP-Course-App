import { KeyRound, Phone } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { errorText, logInWithCode, sendCode } from '../../api/client';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { colors } from '../../ui/theme';

const WAIT = 60_000; // before a code can be asked for again

/** First the mobile number, then the code that was sent to it on WhatsApp. */
export function CodeLogin({ onProblem }: { onProblem: (problem: string | null) => void }) {
  const [phone, setPhone] = useState('');
  const [sent, setSent] = useState<{ to: string; at: number } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'send' | 'check' | null>(null);
  const wait = useSecondsUntil(sent ? sent.at + WAIT : 0);

  const send = async () => {
    setBusy('send');
    onProblem(null);
    try {
      setSent({ to: await sendCode(phone.trim()), at: Date.now() });
      setCode('');
    } catch (error) {
      onProblem(errorText(error));
    }
    setBusy(null);
  };

  const check = async (to: string, digits: string) => {
    setBusy('check');
    onProblem(null);
    try {
      await logInWithCode(to, digits);
    } catch (error) {
      onProblem(errorText(error));
      setBusy(null);
    }
  };

  if (!sent) {
    return (
      <View>
        <TextField
          label="Mobile number"
          hint="The number that your school or coaching has saved for you."
          icon={Phone}
          value={phone}
          onChangeText={setPhone}
          placeholder="98765 43210"
          keyboardType="phone-pad"
          autoComplete="tel"
          returnKeyType="send"
          onSubmitEditing={() => phone.trim() && !busy && send()}
        />
        <Button title="Send code on WhatsApp" onPress={send} loading={busy === 'send'} disabled={!phone.trim()} />
      </View>
    );
  }

  const typeCode = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (digits.length === 6 && digits !== code && !busy) check(sent.to, digits);
  };

  return (
    <View>
      <Text style={styles.sent}>We sent a code to {sent.to} on WhatsApp. It works for 10 minutes.</Text>
      <TextField
        label="Code"
        icon={KeyRound}
        value={code}
        onChangeText={typeCode}
        placeholder="6 digits"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        autoFocus
        returnKeyType="go"
      />
      <Button
        title="Log in"
        onPress={() => check(sent.to, code)}
        loading={busy === 'check'}
        disabled={code.length !== 6 || busy === 'send'}
      />
      <View style={styles.other}>
        <Button
          title={wait > 0 ? `Send again in ${wait} s` : 'Send again'}
          variant="secondary"
          onPress={send}
          loading={busy === 'send'}
          disabled={wait > 0 || busy === 'check'}
        />
        <Button
          title="Change number"
          variant="secondary"
          disabled={busy !== null}
          onPress={() => {
            setSent(null);
            onProblem(null);
          }}
        />
      </View>
    </View>
  );
}

/** Goes by the clock, because timers stand still while the person looks up the code in WhatsApp. */
function useSecondsUntil(time: number): number {
  const [now, setNow] = useState(() => Date.now());
  const seconds = Math.max(0, Math.ceil((time - now) / 1000));

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= time) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [time]);

  return seconds;
}

const styles = StyleSheet.create({
  sent: { fontSize: 15, lineHeight: 21, color: colors.textSecondary, marginBottom: 16 },
  other: { gap: 10, marginTop: 20 },
});
