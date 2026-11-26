import { BookOpen, Lightbulb } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAskDoubt } from '../../api/hooks';
import { ApiError } from '../../lib/api-error';
import { useConfirmLeave } from '../../lib/useConfirmLeave';
import type { AppScreenProps } from '../../navigation/types';
import { BottomBar } from '../../ui/BottomBar';
import { Button } from '../../ui/Button';
import { KeyboardView } from '../../ui/KeyboardView';
import { TextField } from '../../ui/TextField';
import { colors, radius } from '../../ui/theme';

interface Errors {
  title?: string;
  body?: string;
}

const TITLE_MAX = 150;
const BODY_MAX = 2000;

export function AskDoubtScreen({ navigation, route }: AppScreenProps<'AskDoubt'>) {
  const { courseId, courseTitle, lessonId, lessonTitle } = route.params;
  const ask = useAskDoubt(courseId);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const allowLeave = useConfirmLeave(navigation, Boolean(title.trim() || body.trim()), {
    title: 'Discard this doubt?',
    message: "What you've written will be lost.",
  });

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
      {
        onSuccess: () => {
          allowLeave();
          navigation.goBack();
        },
      },
    );
  };

  return (
    <KeyboardView style={styles.fill} headerOffset={56}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.context}>
          <View style={styles.contextIcon}>
            <BookOpen size={18} color={colors.primary} />
          </View>
          <View style={styles.contextText}>
            <Text style={styles.contextLabel}>COURSE</Text>
            <Text style={styles.contextValue}>{courseTitle}</Text>
            {lessonTitle ? <Text style={styles.lesson}>About: {lessonTitle}</Text> : null}
          </View>
        </View>
        <View style={styles.tip}>
          <Lightbulb size={16} color="#B45309" />
          <Text style={styles.tipText}>
            Everyone in this course can see your doubt. Say what you tried and where you got stuck — you'll get a better
            answer.
          </Text>
        </View>
        <TextField
          label="Title"
          placeholder="e.g. How do I set my first price?"
          value={title}
          onChangeText={text => {
            setTitle(text);
            if (errors.title) setErrors(e => ({ ...e, title: undefined }));
          }}
          maxLength={TITLE_MAX}
          returnKeyType="next"
          error={errors.title}
          hint={`${title.trim().length}/${TITLE_MAX}`}
        />
        <TextField
          label="Details"
          placeholder="Explain your doubt…"
          value={body}
          onChangeText={text => {
            setBody(text);
            if (errors.body) setErrors(e => ({ ...e, body: undefined }));
          }}
          maxLength={BODY_MAX}
          multiline
          error={errors.body}
          hint={`${body.trim().length}/${BODY_MAX}`}
        />
        {ask.isError ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {ask.error instanceof ApiError ? ask.error.message : 'Could not post. Please try again.'}
          </Text>
        ) : null}
      </ScrollView>
      <BottomBar>
        <Button title="Post doubt" onPress={submit} loading={ask.isPending} style={styles.button} />
      </BottomBar>
    </KeyboardView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface },
  content: { padding: 20 },
  context: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
    marginBottom: 12,
  },
  contextIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextText: { flex: 1, gap: 2 },
  contextLabel: { fontSize: 11, fontWeight: '800', color: colors.primary, letterSpacing: 0.6 },
  contextValue: { fontSize: 15, fontWeight: '700', color: colors.text },
  lesson: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  tip: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    marginBottom: 18,
  },
  tipText: { flex: 1, fontSize: 13, color: '#92400E', lineHeight: 19 },
  error: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  button: { marginTop: 0 },
});
