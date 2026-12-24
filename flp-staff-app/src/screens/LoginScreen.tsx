import { Lock, Mail } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorText, logIn } from '../api/client';
import { FlpMark } from '../brand/FlpMark';
import { useSession } from '../state/session';
import { Button } from '../ui/Button';
import { KeyboardView } from '../ui/KeyboardView';
import { Notice } from '../ui/Notice';
import { TextField } from '../ui/TextField';
import { colors, typography } from '../ui/theme';

export function LoginScreen() {
  const notice = useSession(s => s.notice);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const passwordInput = useRef<TextInputInstance>(null);

  const submit = async () => {
    if (!email.trim() || !password) {
      setProblem('Enter your email and password.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await logIn(email.trim(), password);
    } catch (error) {
      const text = errorText(error);
      setProblem(text === 'Invalid credentials' ? 'The email or password is wrong.' : text);
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.page}>
      <KeyboardView>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <FlpMark size={72} />
            <Text style={typography.display}>FLP Staff</Text>
            <Text style={typography.text}>Log in with the email and password of your school or coaching.</Text>
          </View>
          {problem || notice ? <Notice kind={problem ? 'error' : 'info'} text={problem ?? notice ?? ''} /> : null}
          <View>
            <TextField
              label="Email"
              icon={Mail}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordInput.current?.focus()}
            />
            <TextField
              label="Password"
              icon={Lock}
              inputRef={passwordInput}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="current-password"
              returnKeyType="go"
              onSubmitEditing={submit}
            />
            <Button title="Log in" onPress={submit} loading={busy} />
          </View>
          <Text style={styles.help}>Forgot your password? Ask your admin to send your login again.</Text>
        </ScrollView>
      </KeyboardView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 20 },
  brand: { gap: 10 },
  help: { fontSize: 14, color: colors.textSecondary, textAlign: 'center' },
});
