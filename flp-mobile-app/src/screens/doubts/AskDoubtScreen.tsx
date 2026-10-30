import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAskDoubt } from '../../api/hooks';
import { ApiError } from '../../lib/api-error';
import type { AppScreenProps } from '../../navigation/types';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { colors, radius } from '../../ui/theme';

interface Errors {
  title?: string;
  body?: string;
}

export function AskDoubtScreen({ navigation, route }: AppScreenProps<'AskDoubt'>) {
  const { courseId, courseTitle, lessonId, lessonTitle } = route.params;
  const ask = useAskDoubt(courseId);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  const submit = () => {
    const t = title.trim();
    const b = body.trim();
    const next: Errors = {};
    if (t.length < 5) next.title = 'Use at least 5 characters';
    if (b.length < 10) next.body = 'Use at least 10 characters';
    setErrors(next);
    if (next.title || next.body) return;
    ask.mutate(
      { title: t, body: b, ...(lessonId ? { lessonId } : {}) },
      { onSuccess: () => navigation.goBack() },
    );
  };

  return (
    <SafeAreaView style={styles.fill} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.context}>
          <Text style={styles.contextLabel}>COURSE</Text>
          <Text style={styles.contextValue}>{courseTitle}</Text>
          {lessonTitle ? <Text style={styles.lesson}>About: {lessonTitle}</Text> : null}
        </View>
        <Text style={styles.tip}>
          Your doubt is shared with everyone in this course. Say what you tried and where you got stuck.
        </Text>
        <TextField
          label="Title"
          placeholder="e.g. How do I set my first price?"
          value={title}
          onChangeText={setTitle}
          maxLength={150}
          error={errors.title}
          hint={`${title.trim().length}/150`}
        />
        <TextField
          label="Details"
          placeholder="Explain your doubt…"
          value={body}
          onChangeText={setBody}
          maxLength={2000}
          multiline
          error={errors.body}
          hint={`${body.trim().length}/2000`}
        />
        {ask.isError ? (
          <Text style={styles.error}>
            {ask.error instanceof ApiError ? ask.error.message : 'Could not post. Please try again.'}
          </Text>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button title="Post doubt" onPress={submit} loading={ask.isPending} style={styles.button} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface },
  content: { padding: 20 },
  context: { padding: 14, borderRadius: radius.md, backgroundColor: colors.primarySoft, gap: 2, marginBottom: 12 },
  contextLabel: { fontSize: 11, fontWeight: '700', color: colors.primary, letterSpacing: 0.5 },
  contextValue: { fontSize: 15, fontWeight: '700', color: colors.text },
  lesson: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  tip: { fontSize: 13, color: colors.textSecondary, lineHeight: 19, marginBottom: 16 },
  error: { color: colors.danger, fontSize: 14 },
  footer: { padding: 20, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  button: { marginTop: 0 },
});
