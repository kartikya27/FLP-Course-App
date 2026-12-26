import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlpMark } from '../brand/FlpMark';
import { useSession } from '../state/session';
import { KeyboardView } from '../ui/KeyboardView';
import { Notice } from '../ui/Notice';
import { Segmented } from '../ui/Segmented';
import { colors, typography } from '../ui/theme';
import { CodeLogin } from './login/CodeLogin';
import { EmailLogin } from './login/EmailLogin';

const WAYS = [
  { value: 'email', label: 'Email & password' },
  { value: 'whatsapp', label: 'WhatsApp code' },
] as const;

export function LoginScreen() {
  const notice = useSession(s => s.notice);
  const [way, setWay] = useState<(typeof WAYS)[number]['value']>('email');
  const [problem, setProblem] = useState<string | null>(null);

  return (
    <SafeAreaView style={styles.page}>
      <KeyboardView>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <FlpMark size={72} />
            <Text style={typography.display}>FLP Staff</Text>
            <Text style={typography.text}>Log in to your school or coaching.</Text>
          </View>
          <Segmented
            options={WAYS}
            value={way}
            onChange={next => {
              setWay(next);
              setProblem(null);
            }}
          />
          {problem || notice ? <Notice kind={problem ? 'error' : 'info'} text={problem ?? notice ?? ''} /> : null}
          {way === 'email' ? <EmailLogin onProblem={setProblem} /> : <CodeLogin onProblem={setProblem} />}
        </ScrollView>
      </KeyboardView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 20 },
  brand: { gap: 10 },
});
