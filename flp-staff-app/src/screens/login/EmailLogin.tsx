import { Lock, Mail } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import { errorText, logIn } from '../../api/client';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { colors } from '../../ui/theme';

export function EmailLogin({ onProblem }: { onProblem: (problem: string | null) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const passwordInput = useRef<TextInputInstance>(null);

  const submit = async () => {
    if (!email.trim() || !password) {
      onProblem('Enter your email and password.');
      return;
    }
    setBusy(true);
    onProblem(null);
    try {
      await logIn(email.trim(), password);
    } catch (error) {
      const text = errorText(error);
      onProblem(text === 'Invalid credentials' ? 'The email or password is wrong.' : text);
      setBusy(false);
    }
  };

  return (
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
      <Text style={styles.help}>Forgot your password? Ask your admin to send your login again.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  help: { fontSize: 14, color: colors.textSecondary, textAlign: 'center', marginTop: 20 },
});
