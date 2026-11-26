import { BookOpen, Send } from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDoubt, useReplyToDoubt } from '../../api/hooks';
import type { DoubtAuthor } from '../../api/types';
import { ApiError } from '../../lib/api-error';
import { plural, timeAgo } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { KeyboardView } from '../../ui/KeyboardView';
import { ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, radius, shadow } from '../../ui/theme';

function Byline({ author, isMine, at }: { author: DoubtAuthor; isMine: boolean; at: string }) {
  return (
    <View style={styles.byline}>
      <Avatar name={author.displayName} size={30} staff={author.isStaff} />
      <Text style={styles.name} numberOfLines={1}>
        {isMine ? 'You' : author.displayName}
      </Text>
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
  const scroll = useRef<ScrollViewInstance>(null);
  const insets = useSafeAreaInsets();

  if (doubt.isPending) return <LoadingView />;
  if (doubt.isError) {
    return (
      <ErrorView
        message={doubt.error instanceof ApiError ? doubt.error.message : undefined}
        onRetry={() => doubt.refetch()}
      />
    );
  }
  const d = doubt.data;
  const canSend = text.trim().length > 0 && !reply.isPending;

  const send = () => {
    if (!canSend) return;
    reply.mutate(text.trim(), {
      onSuccess: () => {
        setText('');
        setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 300);
      },
    });
  };

  return (
    <KeyboardView style={styles.fill}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={doubt.isRefetching}
            onRefresh={() => {
              doubt.refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.question}>
          <View style={styles.tags}>
            <Badge
              label={d.status === 'answered' ? 'ANSWERED' : 'OPEN'}
              tone={d.status === 'answered' ? 'success' : 'warning'}
            />
            {d.lesson ? (
              <View style={styles.lesson}>
                <BookOpen size={12} color={colors.primary} />
                <Text style={styles.lessonText} numberOfLines={1}>
                  About: {d.lesson.title}
                </Text>
              </View>
            ) : null}
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            {d.title}
          </Text>
          <Text selectable style={styles.body}>
            {d.body}
          </Text>
          <Byline author={d.author} isMine={d.isMine} at={d.createdAt} />
        </View>

        <Text style={styles.count}>{plural(d.replies.length, 'reply', 'replies')}</Text>
        {d.replies.length === 0 ? (
          <Text style={styles.noReplies}>No replies yet. Your teacher or a classmate will answer here.</Text>
        ) : null}
        {d.replies.map(r => (
          <View key={r.id} style={[styles.reply, r.author.isStaff && styles.staffReply, r.isMine && styles.mineReply]}>
            <Byline author={r.author} isMine={r.isMine} at={r.createdAt} />
            <Text selectable style={styles.replyBody}>
              {r.body}
            </Text>
          </View>
        ))}
        {reply.isError ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {reply.error instanceof ApiError ? reply.error.message : 'Could not send. Please try again.'}
          </Text>
        ) : null}
      </ScrollView>

      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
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
          accessibilityState={{ disabled: !canSend, busy: reply.isPending }}
          disabled={!canSend}
          onPress={send}
          style={[styles.send, !canSend && styles.sendDisabled]}
        >
          {reply.isPending ? <ActivityIndicator color="#FFFFFF" /> : <Send size={18} color="#FFFFFF" />}
        </Pressable>
      </View>
    </KeyboardView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 24 },
  question: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  lesson: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 1,
  },
  lessonText: { fontSize: 12, color: colors.primary, fontWeight: '700', flexShrink: 1 },
  title: { fontSize: 20, fontWeight: '800', color: colors.text, lineHeight: 26 },
  body: { fontSize: 15, lineHeight: 23, color: colors.text },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 14, fontWeight: '700', color: colors.text, flexShrink: 1 },
  time: { fontSize: 12, color: colors.muted, marginLeft: 'auto' },
  count: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textSecondary,
    marginTop: 22,
    marginBottom: 10,
    letterSpacing: 0.3,
  },
  noReplies: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  reply: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 14,
    gap: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  staffReply: { borderColor: '#BFD3EE', backgroundColor: colors.primarySoft },
  mineReply: { borderColor: '#BFE3D3' },
  replyBody: { fontSize: 15, lineHeight: 22, color: colors.text },
  error: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 14,
    paddingTop: 11,
    paddingBottom: 11,
    borderRadius: 22,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 15,
    color: colors.text,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.4 },
});
