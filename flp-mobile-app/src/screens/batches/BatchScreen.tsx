import { Lock, Megaphone, PlayCircle, Reply, Send, Video as VideoIcon, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBatch, useBatchMessages, useMarkBatchRead, useSendBatchMessage } from '../../api/hooks';
import type { BatchDetail, BatchMessage, BatchSession } from '../../api/types';
import { ApiError } from '../../lib/api-error';
import { KeyboardView } from '../../ui/KeyboardView';
import { formatIstTime, formatWhen, timeAgo } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Badge } from '../../ui/Badge';
import { ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, radius } from '../../ui/theme';

const URL_PATTERN = /(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"])/g;

// Message text with tappable web links.
function LinkedText({ text, style }: { text: string; style: object }) {
  const parts = text.split(URL_PATTERN);
  return (
    <Text style={style}>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <Text key={i} style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(part).catch(() => undefined)}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
}

function Bubble({ m, onReply }: { m: BatchMessage; onReply: (m: BatchMessage) => void }) {
  const fromTeacher = !m.mine;
  return (
    <View style={[styles.row, m.mine && styles.rowMine]}>
      <View
        style={[
          styles.bubble,
          m.kind === 'announcement' && styles.announcement,
          m.kind === 'to_student' && styles.privateToMe,
          m.mine && styles.mine,
        ]}
      >
        {fromTeacher ? (
          <View style={styles.meta}>
            {m.kind === 'announcement' ? <Megaphone size={13} color={colors.primary} /> : <Lock size={12} color={colors.brandGreen} />}
            <Text style={styles.sender}>{m.sender.name}</Text>
            <Text style={styles.metaText}>{m.kind === 'announcement' ? 'To everyone' : 'Only you can see this'}</Text>
          </View>
        ) : null}
        {m.replyTo ? (
          <View style={[styles.quote, m.mine && styles.quoteMine]}>
            <Text style={[styles.quoteName, m.mine && styles.onBlue]}>{m.replyTo.senderName}</Text>
            <Text style={[styles.quoteBody, m.mine && styles.onBlueMuted]} numberOfLines={2}>
              {m.replyTo.body}
            </Text>
          </View>
        ) : null}
        <LinkedText text={m.body} style={[styles.body, m.mine && styles.onBlue]} />
        <View style={styles.footerRow}>
          <Text style={[styles.time, m.mine && styles.onBlueMuted]}>{timeAgo(m.createdAt)}</Text>
          {fromTeacher ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Reply to ${m.sender.name}`}
              onPress={() => onReply(m)}
              hitSlop={10}
              style={styles.replyButton}
            >
              <Reply size={14} color={colors.primary} />
              <Text style={styles.replyText}>Reply</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function Chat({ batchId }: { batchId: string }) {
  const messages = useBatchMessages(batchId);
  const send = useSendBatchMessage(batchId);
  const markRead = useMarkBatchRead(batchId);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<BatchMessage | null>(null);
  const list = useRef<FlatList<BatchMessage>>(null);
  const lastId = messages.data?.at(-1)?.id;
  const markReadNow = markRead.mutate;

  useEffect(() => {
    if (lastId) markReadNow();
  }, [lastId, markReadNow]);

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    send.mutate(replyTo ? { body, replyToId: replyTo.id } : { body }, {
      onSuccess: () => {
        setText('');
        setReplyTo(null);
      },
    });
  };
  const sendError = send.error instanceof ApiError ? send.error.message : send.isError ? 'Could not send. Try again.' : null;

  return (
    <KeyboardView>
      {messages.isPending ? (
        <LoadingView />
      ) : messages.isError ? (
        <ErrorView onRetry={() => messages.refetch()} />
      ) : (
        <FlatList
          ref={list}
          data={messages.data}
          keyExtractor={m => m.id}
          contentContainerStyle={styles.messages}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          // The keyboard shrinks the list: keep the newest message in view.
          onLayout={() => list.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<Text style={styles.empty}>No messages yet. Your teacher's notes and links will appear here.</Text>}
          renderItem={({ item }) => <Bubble m={item} onReply={setReplyTo} />}
        />
      )}
      <View style={styles.composer}>
        {replyTo ? (
          <View style={styles.replying}>
            <Reply size={14} color={colors.primary} />
            <Text style={styles.replyingText} numberOfLines={1}>
              Replying to {replyTo.sender.name}: {replyTo.body}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={() => setReplyTo(null)} hitSlop={10}>
              <X size={16} color={colors.muted} />
            </Pressable>
          </View>
        ) : null}
        <View style={styles.inputRow}>
          <TextInput
            accessibilityLabel="Message your teacher"
            placeholder="Message your teacher"
            placeholderTextColor={colors.muted}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={2000}
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: !text.trim() || send.isPending }}
            disabled={!text.trim() || send.isPending}
            onPress={submit}
            style={[styles.send, (!text.trim() || send.isPending) && styles.sendDisabled]}
          >
            <Send size={18} color="#FFFFFF" />
          </Pressable>
        </View>
        <View style={styles.privacy}>
          <Lock size={11} color={colors.muted} />
          <Text style={styles.privacyText}>Only your teacher sees your messages</Text>
        </View>
        {sendError ? <Text style={styles.error}>{sendError}</Text> : null}
      </View>
    </KeyboardView>
  );
}

function SessionCard({ s, onOpen }: { s: BatchSession; onOpen: () => void }) {
  const live = s.status === 'live';
  const over = s.status === 'ended' || new Date(s.endsAt).getTime() <= Date.now();
  const marked = s.attendance?.status;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={s.title} onPress={onOpen} style={styles.session}>
      <View style={styles.sessionWhen}>
        <Text style={styles.sessionTime}>{formatIstTime(s.startsAt)}</Text>
        <Text style={styles.sessionDay}>{formatWhen(s.startsAt).split(',')[0]}</Text>
      </View>
      <View style={styles.sessionMain}>
        <Text style={styles.sessionTitle} numberOfLines={2}>
          {s.title}
        </Text>
        <View style={styles.sessionTags}>
          {live ? <Badge label="LIVE NOW" tone="live" /> : null}
          {s.status === 'ended' && !marked ? <Badge label="ENDED" /> : null}
          {marked === 'present' ? <Badge label="PRESENT" tone="success" /> : null}
          {marked === 'absent' ? <Badge label="ABSENT" tone="danger" /> : null}
          {over && s.attendance && !marked && s.status !== 'cancelled' ? <Badge label="NOT MARKED" /> : null}
          {!over && s.attendance?.mode === 'offline' ? <Badge label="OFFLINE" tone="primary" /> : null}
          {s.recordingCount ? (
            <View style={styles.recorded}>
              <PlayCircle size={13} color={colors.brandGreen} />
              <Text style={styles.recordedText}>Recording</Text>
            </View>
          ) : null}
        </View>
      </View>
      {s.canJoin ? <VideoIcon size={20} color={colors.live} /> : null}
    </Pressable>
  );
}

function AttendanceSummary({ batch }: { batch: BatchDetail }) {
  const a = batch.attendance;
  if (!a) return null;
  const percent = a.held ? Math.round((a.present / a.held) * 100) : null;
  return (
    <View style={styles.summary} accessible accessibilityLabel={percent === null ? 'No classes held yet' : `Attendance ${percent} percent`}>
      <View style={styles.flex}>
        <Text style={styles.summaryTitle}>Your attendance</Text>
        <Text style={styles.summaryNote}>
          {percent === null
            ? 'Shows here after your first class.'
            : `${a.present} of ${a.held} classes${a.absent ? `, ${a.absent} absent` : ''}`}
          {batch.myMode === 'offline' ? ' · You usually attend offline' : ''}
        </Text>
      </View>
      {percent !== null ? <Text style={styles.summaryPercent}>{percent}%</Text> : null}
    </View>
  );
}

function Classes({ batch, onOpen }: { batch: BatchDetail; onOpen: (id: string) => void }) {
  const sessions = batch.sessions;
  const now = Date.now();
  const upcoming = sessions.filter(s => s.status !== 'ended' && new Date(s.endsAt).getTime() > now);
  const past = sessions.filter(s => !upcoming.includes(s)).reverse();
  return (
    <ScrollView contentContainerStyle={styles.classes}>
      <AttendanceSummary batch={batch} />
      {upcoming.length ? <Text style={styles.sessionHint}>Tap a class to choose online or offline.</Text> : null}
      {upcoming.length ? <Text style={styles.groupTitle}>Coming up</Text> : null}
      {upcoming.map(s => (
        <SessionCard key={s.id} s={s} onOpen={() => onOpen(s.id)} />
      ))}
      {past.length ? <Text style={styles.groupTitle}>Earlier classes</Text> : null}
      {past.map(s => (
        <SessionCard key={s.id} s={s} onOpen={() => onOpen(s.id)} />
      ))}
      {!sessions.length ? <Text style={styles.empty}>Your teacher hasn't scheduled classes yet.</Text> : null}
    </ScrollView>
  );
}

// One batch: the private chat with the teacher, and the batch's classes (with recordings).
export function BatchScreen({ navigation, route }: AppScreenProps<'Batch'>) {
  const { id, name } = route.params;
  const batch = useBatch(id);
  const [tab, setTab] = useState<'chat' | 'classes'>('chat');

  useEffect(() => {
    navigation.setOptions({ title: batch.data?.name ?? name ?? 'Batch' });
  }, [batch.data?.name, name, navigation]);

  return (
    <SafeAreaView style={styles.fill} edges={['bottom']}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {(['chat', 'classes'] as const).map(t => (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            onPress={() => setTab(t)}
            style={[styles.tab, tab === t && styles.tabOn]}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>{t === 'chat' ? 'Chat' : 'Classes'}</Text>
          </Pressable>
        ))}
      </View>
      {tab === 'chat' ? (
        <Chat batchId={id} />
      ) : batch.isPending ? (
        <LoadingView />
      ) : batch.isError ? (
        <ErrorView onRetry={() => batch.refetch()} />
      ) : (
        <Classes batch={batch.data} onOpen={classId => navigation.navigate('LiveClass', { id: classId })} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    marginBottom: 8,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  summaryNote: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  summaryPercent: { fontSize: 24, fontWeight: '800', color: colors.primary },
  sessionHint: { fontSize: 12, color: colors.muted, marginBottom: 4 },
  tabs: {
    flexDirection: 'row',
    margin: 12,
    marginBottom: 4,
    padding: 4,
    borderRadius: radius.md,
    backgroundColor: '#E8EDF5',
  },
  tab: { flex: 1, paddingVertical: 8, borderRadius: radius.sm, alignItems: 'center' },
  tabOn: { backgroundColor: colors.surface },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.textSecondary },
  tabTextOn: { color: colors.text },
  messages: { padding: 12, gap: 10 },
  empty: { textAlign: 'center', color: colors.muted, fontSize: 14, padding: 32 },
  row: { flexDirection: 'row', justifyContent: 'flex-start' },
  rowMine: { justifyContent: 'flex-end' },
  bubble: {
    maxWidth: '86%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderTopLeftRadius: 4,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  announcement: { backgroundColor: colors.primarySoft, borderColor: '#CFDCEE' },
  privateToMe: { backgroundColor: colors.brandGreenSoft, borderColor: '#BFE3D3' },
  mine: { backgroundColor: colors.primary, borderColor: colors.primary, borderTopLeftRadius: radius.lg, borderTopRightRadius: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  sender: { fontSize: 13, fontWeight: '700', color: colors.text },
  metaText: { fontSize: 12, color: colors.textSecondary },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.primary, paddingLeft: 8, marginBottom: 6 },
  quoteMine: { borderLeftColor: 'rgba(255,255,255,0.7)' },
  quoteName: { fontSize: 12, fontWeight: '700', color: colors.text },
  quoteBody: { fontSize: 12, color: colors.textSecondary },
  body: { fontSize: 15, lineHeight: 21, color: colors.text },
  link: { color: colors.primary, textDecorationLine: 'underline' },
  onBlue: { color: '#FFFFFF' },
  onBlueMuted: { color: 'rgba(255,255,255,0.8)' },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, gap: 12 },
  time: { fontSize: 11, color: colors.muted },
  replyButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  replyText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  composer: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface, padding: 10, gap: 6 },
  replying: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  replyingText: { flex: 1, fontSize: 12, color: colors.primaryDark },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.background,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  sendDisabled: { opacity: 0.45 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 6 },
  privacyText: { fontSize: 11, color: colors.muted },
  error: { fontSize: 12, color: colors.danger, paddingHorizontal: 6 },
  classes: { padding: 12, gap: 10 },
  groupTitle: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, marginTop: 6 },
  session: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sessionWhen: { width: 68 },
  sessionTime: { fontSize: 15, fontWeight: '800', color: colors.text },
  sessionDay: { fontSize: 12, color: colors.muted, marginTop: 2 },
  sessionMain: { flex: 1, gap: 6 },
  sessionTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  sessionTags: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recorded: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  recordedText: { fontSize: 12, fontWeight: '600', color: colors.brandGreen },
});
