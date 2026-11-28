import { CheckCircle2, CircleDot, Sparkles, UserCheck, XCircle } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuizAttempt, useStartQuiz, useSubmitQuiz } from '../../api/hooks';
import type { QuizAttempt, QuizVerdict } from '../../api/types';
import { ApiError } from '../../lib/api-error';
import { useConfirmLeave } from '../../lib/useConfirmLeave';
import type { AppScreenProps } from '../../navigation/types';
import { Button } from '../../ui/Button';
import { KeyboardView } from '../../ui/KeyboardView';
import { ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, radius } from '../../ui/theme';

const apiMessage = (err: unknown, fallback: string) => (err instanceof ApiError && err.status !== 0 ? err.message : fallback);

const verdictLook: Record<QuizVerdict, { label: string; icon: typeof CheckCircle2; color: string; bg: string }> = {
  correct: { label: 'Correct', icon: CheckCircle2, color: colors.success, bg: colors.successSoft },
  partly: { label: 'Partly right', icon: CircleDot, color: '#B45309', bg: colors.accentSoft },
  wrong: { label: 'Not right', icon: XCircle, color: colors.danger, bg: colors.dangerSoft },
};

function Answering({ attempt, onDone }: { attempt: QuizAttempt; onDone: (a: QuizAttempt) => void }) {
  const submit = useSubmitQuiz(attempt.id);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const filled = attempt.items.filter(i => (answers[i.questionId] ?? '').trim()).length;
  const all = filled === attempt.items.length;
  const error = submit.isError ? apiMessage(submit.error, 'Could not send your answers. Try again.') : null;

  const send = () =>
    Alert.alert('Send your answers?', "You can't change them after this.", [
      { text: 'Keep editing', style: 'cancel' },
      {
        text: 'Send',
        onPress: () =>
          submit.mutate(
            attempt.items.map(i => ({ questionId: i.questionId, answer: (answers[i.questionId] ?? '').trim() })),
            { onSuccess: onDone },
          ),
      },
    ]);

  return (
    <KeyboardView>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.intro}>
          <Sparkles size={20} color={colors.primary} />
          <Text style={styles.introText}>
            Answer in your own words, in English or Hindi. The AI checks your answers, and your teacher sees the report.
          </Text>
        </View>
        {attempt.items.map((item, n) => (
          <View key={item.questionId} style={styles.question}>
            <Text style={styles.questionNo}>Question {n + 1} of {attempt.items.length}</Text>
            <Text style={styles.questionText}>{item.question}</Text>
            <TextInput
              accessibilityLabel={`Answer to question ${n + 1}`}
              placeholder="Your answer"
              placeholderTextColor={colors.muted}
              multiline
              maxLength={2000}
              editable={!submit.isPending}
              value={answers[item.questionId] ?? ''}
              onChangeText={text => setAnswers(a => ({ ...a, [item.questionId]: text }))}
              style={styles.input}
            />
          </View>
        ))}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        <Button title="Send answers" onPress={send} disabled={!all} loading={submit.isPending} />
        {!all ? <Text style={styles.hint}>Answer all {attempt.items.length} questions to send.</Text> : null}
      </ScrollView>
    </KeyboardView>
  );
}

function Result({ attempt, onRetry, retrying, onBack }: { attempt: QuizAttempt; onRetry: () => void; retrying: boolean; onBack: () => void }) {
  const marked = attempt.status === 'graded';
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {marked ? (
        <View style={styles.scoreCard} accessible accessibilityLabel={`${attempt.correct} of ${attempt.total} correct`}>
          <Text style={styles.score}>
            {attempt.correct}/{attempt.total}
          </Text>
          <Text style={styles.scoreText}>
            correct{attempt.partly ? `, ${attempt.partly} partly right` : ''}
          </Text>
          <Text style={styles.scoreNote}>Your teacher has this report.</Text>
        </View>
      ) : (
        <View style={styles.waitCard}>
          <UserCheck size={22} color={colors.primary} />
          <Text style={styles.waitText}>Your teacher will mark your answers. Check back here later.</Text>
        </View>
      )}
      {attempt.teacherNote ? (
        <View style={styles.note}>
          <Text style={styles.noteTitle}>Note from your teacher</Text>
          <Text style={styles.noteText}>{attempt.teacherNote}</Text>
        </View>
      ) : null}
      {attempt.items.map((item, n) => {
        const look = item.verdict ? verdictLook[item.verdict] : null;
        const Icon = look?.icon;
        return (
          <View key={item.questionId} style={styles.question}>
            <Text style={styles.questionNo}>Question {n + 1}</Text>
            <Text style={styles.questionText}>{item.question}</Text>
            <Text style={styles.label}>Your answer</Text>
            <Text style={styles.answer}>{item.answer}</Text>
            {look && Icon ? (
              <View style={[styles.verdict, { backgroundColor: look.bg }]}>
                <Icon size={18} color={look.color} />
                <View style={styles.flex}>
                  <Text style={[styles.verdictLabel, { color: look.color }]}>
                    {look.label}
                    {item.byTeacher ? ' · marked by your teacher' : ''}
                  </Text>
                  {item.feedback ? <Text style={styles.feedback}>{item.feedback}</Text> : null}
                </View>
              </View>
            ) : null}
            {item.answerKey ? (
              <Text style={styles.key}>
                <Text style={styles.keyLabel}>What we were looking for: </Text>
                {item.answerKey}
              </Text>
            ) : null}
          </View>
        );
      })}
      {marked && attempt.attemptsLeft > 0 ? (
        <Button
          title={`Try again with new questions (${attempt.attemptsLeft} left)`}
          variant="secondary"
          onPress={onRetry}
          loading={retrying}
        />
      ) : null}
      <Button title="Back to the course" variant="ghost" onPress={onBack} style={styles.back} />
    </ScrollView>
  );
}

// A chapter quiz: 3 questions, answered in the student's own words and marked by the AI.
export function QuizScreen({ navigation, route }: AppScreenProps<'Quiz'>) {
  const { sectionId, chapterTitle } = route.params;
  const [attemptId, setAttemptId] = useState<string | null>(route.params.attemptId ?? null);
  const start = useStartQuiz();
  const attempt = useQuizAttempt(attemptId);
  const started = useRef(false);
  const startQuiz = start.mutate;
  const answering = attempt.data?.status === 'open';
  const allowLeave = useConfirmLeave(navigation, answering, {
    title: 'Leave the quiz?',
    message: 'Your answers are not sent yet. The same questions will be here when you come back.',
  });

  useEffect(() => {
    navigation.setOptions({ title: chapterTitle ? `Quiz: ${chapterTitle}` : 'Chapter quiz' });
  }, [chapterTitle, navigation]);

  // Opened without an attempt: start one (or reopen the unanswered one) once.
  useEffect(() => {
    if (attemptId || started.current) return;
    started.current = true;
    startQuiz(sectionId, { onSuccess: a => setAttemptId(a.id) });
  }, [attemptId, sectionId, startQuiz]);

  if (start.isError && !attemptId) {
    return <ErrorView message={apiMessage(start.error, "We couldn't open the quiz. Try again.")} onRetry={() => startQuiz(sectionId, { onSuccess: a => setAttemptId(a.id) })} />;
  }
  if (!attemptId || attempt.isPending) return <LoadingView label="Opening the quiz" />;
  if (attempt.isError) return <ErrorView onRetry={() => attempt.refetch()} />;
  const a = attempt.data;

  return (
    <SafeAreaView style={styles.fill} edges={['bottom']}>
      {a.status === 'open' ? (
        <Answering attempt={a} onDone={next => setAttemptId(next.id)} />
      ) : a.status === 'grading' ? (
        <View style={styles.center} accessibilityRole="progressbar" accessibilityLabel="Checking your answers">
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.checking}>Checking your answers…</Text>
          <Text style={styles.hint}>This takes a few seconds.</Text>
        </View>
      ) : (
        <Result
          attempt={a}
          retrying={start.isPending}
          onRetry={() => startQuiz(sectionId, { onSuccess: next => setAttemptId(next.id) })}
          onBack={() => {
            allowLeave();
            navigation.goBack();
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { padding: 20, paddingBottom: 40, gap: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 },
  intro: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: radius.lg, backgroundColor: colors.primarySoft },
  introText: { flex: 1, fontSize: 14, color: colors.text, lineHeight: 20 },
  question: {
    padding: 16,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  questionNo: { fontSize: 12, fontWeight: '700', color: colors.muted, letterSpacing: 0.4 },
  questionText: { fontSize: 16, fontWeight: '700', color: colors.text, lineHeight: 22 },
  input: {
    minHeight: 90,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.background,
  },
  error: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 13, color: colors.textSecondary, textAlign: 'center' },
  checking: { fontSize: 17, fontWeight: '700', color: colors.text },
  scoreCard: { alignItems: 'center', padding: 20, borderRadius: radius.xl, backgroundColor: colors.primaryDeep, gap: 2 },
  score: { fontSize: 40, fontWeight: '800', color: '#FFFFFF' },
  scoreText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  scoreNote: { fontSize: 13, color: colors.onPrimaryMuted, marginTop: 6 },
  waitCard: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 16, borderRadius: radius.lg, backgroundColor: colors.primarySoft },
  waitText: { flex: 1, fontSize: 14, color: colors.text, lineHeight: 20 },
  note: { padding: 14, borderRadius: radius.lg, backgroundColor: colors.brandGreenSoft, gap: 4 },
  noteTitle: { fontSize: 13, fontWeight: '700', color: colors.text },
  noteText: { fontSize: 14, color: colors.text, lineHeight: 20 },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted },
  answer: { fontSize: 15, color: colors.text, lineHeight: 21 },
  verdict: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: radius.md },
  verdictLabel: { fontSize: 14, fontWeight: '700' },
  feedback: { fontSize: 14, color: colors.text, lineHeight: 20, marginTop: 2 },
  key: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  keyLabel: { fontWeight: '700', color: colors.text },
  back: { marginTop: 0 },
});
