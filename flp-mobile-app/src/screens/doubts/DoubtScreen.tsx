import { Send } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDoubt, useReplyToDoubt } from '../../api/hooks';
import type { DoubtAuthor } from '../../api/types';
import { ApiError } from '../../lib/api-error';
import { timeAgo } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, radius, typography } from '../../ui/theme';

function Byline({ author, isMine, at }: { author: DoubtAuthor; isMine: boolean; at: string }) {
  return (
    <View style={styles.byline}>
      <Avatar name={author.displayName} size={30} staff={author.isStaff} />
      <Text style={styles.name}>{isMine ? 'You' : author.displayName}</Text>
      {author.isStaff ? <Badge label="FLP TEAM" tone="primary" /> : null}
      <Text style={styles.time}>{timeAgo(at)}</Text>
    </View>
  );
}

export function DoubtScreen({ route }: AppScreenProps<'Doubt'>) {
  const { id, courseId } = route.params;
  const doubt = useDoubt(id);
  const reply = useReplyToDoubt(id, courseId);
  const [text, setText] = useState('');

  if (doubt.isPending) return <LoadingView />;
  if (doubt.isError) {
    return <ErrorView message={doubt.error instanceof ApiError ? doubt.error.message : undefined} onRetry={() => doubt.refetch()} />;
  }
  const d = doubt.data;
  const canSend = text.trim().length > 0 && !reply.isPending;

  const send = () => {
    if (!canSend) return;
    reply.mutate(text.trim(), { onSuccess: () => setText('') });
  };

  return (
    <SafeAreaView style={styles.fill} edges={['bottom']}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.question}>
            <View style={styles.tags}>
              <Badge label={d.status === 'answered' ? 'ANSWERED' : 'OPEN'} tone={d.status === 'answered' ? 'success' : 'warning'} />
              {d.lesson ? <Text style={styles.lesson}>About: {d.lesson.title}</Text> : null}
            </View>
            <Text style={[typography.title, styles.title]}>{d.title}</Text>
            <Text style={styles.body}>{d.body}</Text>
            <Byline author={d.author} isMine={d.isMine} at={d.createdAt} />
          </View>

          <Text style={styles.count}>
            {d.replies.length} {d.replies.length === 1 ? 'reply' : 'replies'}
          </Text>
          {d.replies.map(r => (
            <View key={r.id} style={[styles.reply, r.author.isStaff && styles.staffReply]}>
              <Byline author={r.author} isMine={r.isMine} at={r.createdAt} />
              <Text style={styles.replyBody}>{r.body}</Text>
            </View>
          ))}
          {reply.isError ? (
            <Text style={styles.error}>
              {reply.error instanceof ApiError ? reply.error.message : 'Could not send. Please try again.'}
            </Text>
          ) : null}
        </ScrollView>

        <View style={styles.composer}>
          <TextInput
            accessibilityLabel="Write a reply"
            placeholder="Write a reply…"
            placeholderTextColor={colors.muted}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={2000}
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send reply"
            accessibilityState={{ disabled: !canSend }}
            disabled={!canSend}
            onPress={send}
            style={[styles.send, !canSend && styles.sendDisabled]}
          >
            <Send size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 24 },
  question: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 16, gap: 10, borderWidth: 1, borderColor: colors.border },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  lesson: { fontSize: 12, color: colors.primary, fontWeight: '600' },
  title: { marginBottom: 0 },
  body: { fontSize: 15, lineHeight: 22, color: colors.text },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 14, fontWeight: '700', color: colors.text },
  time: { fontSize: 12, color: colors.muted, marginLeft: 'auto' },
  count: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, marginTop: 20, marginBottom: 10 },
  reply: { backgroundColor: colors.surface, borderRadius: radius.md, padding: 14, gap: 8, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  staffReply: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  replyBody: { fontSize: 15, lineHeight: 22, color: colors.text },
  error: { color: colors.danger, fontSize: 13 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.lg,
    backgroundColor: colors.background,
    fontSize: 15,
    color: colors.text,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  sendDisabled: { opacity: 0.4 },
});
