import { ChevronRight, MessageCircleQuestion, MessagesSquare, Radio } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMyBatches } from '../../api/hooks';
import type { Batch } from '../../api/types';
import { formatWhen } from '../../lib/format';
import type { TabScreenProps } from '../../navigation/types';
import { Avatar } from '../../ui/Avatar';
import { Gradient } from '../../ui/Gradient';
import { EmptyState, ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, radius, shadow, typography } from '../../ui/theme';

function NextClass({ batch }: { batch: Batch }) {
  const next = batch.nextClass;
  if (!next) return <Text style={styles.muted}>No class scheduled yet</Text>;
  const live = next.status === 'live';
  return (
    <View style={[styles.next, live && styles.nextLive]}>
      <Radio size={14} color={live ? colors.live : colors.primary} />
      <Text style={[styles.nextText, live && styles.nextTextLive]} numberOfLines={1}>
        {live ? 'Live now: ' : `${formatWhen(next.startsAt)}: `}
        {next.title}
      </Text>
    </View>
  );
}

// The Batches tab: each batch a student is in, with its next class and new messages from the teacher.
export function BatchesScreen({ navigation }: TabScreenProps<'Batches'>) {
  const batches = useMyBatches();

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={typography.display}>Batches</Text>
        <Text style={styles.subtitle}>Your live batch classes, and a private line to your teacher.</Text>

        {batches.isPending ? (
          <LoadingView />
        ) : batches.isError ? (
          <ErrorView onRetry={() => batches.refetch()} />
        ) : batches.data.length === 0 ? (
          <EmptyState
            icon={MessagesSquare}
            title="You're not in a batch yet"
            message="When FLP adds you to a batch, its classes and chat appear here."
          />
        ) : (
          batches.data.map(b => (
            <Pressable
              key={b.id}
              accessibilityRole="button"
              accessibilityLabel={`${b.name}${b.unreadCount ? `, ${b.unreadCount} new messages` : ''}`}
              onPress={() => navigation.navigate('Batch', { id: b.id, name: b.name })}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
              <Gradient from={colors.primaryDeep} to={colors.primary} style={styles.cardTop}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {b.name}
                </Text>
                {b.unreadCount ? (
                  <View style={styles.unread}>
                    <Text style={styles.unreadText}>{b.unreadCount} new</Text>
                  </View>
                ) : null}
              </Gradient>
              <View style={styles.cardBody}>
                <View style={styles.teacher}>
                  <Avatar name={b.teacher.fullName} size={32} staff />
                  <View style={styles.teacherText}>
                    <Text style={styles.teacherName}>{b.teacher.fullName}</Text>
                    <Text style={styles.muted} numberOfLines={1}>
                      {b.course?.title ?? 'Your teacher'}
                    </Text>
                  </View>
                  <ChevronRight size={18} color={colors.muted} />
                </View>
                <NextClass batch={b} />
                {b.lastMessage ? (
                  <Text style={styles.preview} numberOfLines={1}>
                    {b.lastMessage.fromTeacher ? `${b.teacher.fullName.split(' ')[0]}: ` : 'You: '}
                    {b.lastMessage.body}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          ))
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Course Q&A: ask questions in your courses"
          onPress={() => navigation.navigate('DoubtsHome')}
          style={({ pressed }) => [styles.qa, pressed && styles.pressed]}
        >
          <View style={styles.qaIcon}>
            <MessageCircleQuestion size={20} color={colors.primary} />
          </View>
          <View style={styles.teacherText}>
            <Text style={styles.teacherName}>Course Q&A</Text>
            <Text style={styles.muted}>Ask questions in your courses and read answers.</Text>
          </View>
          <ChevronRight size={18} color={colors.muted} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 32, gap: 14 },
  subtitle: { fontSize: 15, color: colors.textSecondary, marginTop: -6, marginBottom: 6 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...shadow.card },
  pressed: { opacity: 0.92 },
  cardTop: { padding: 16, minHeight: 74, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  cardTitle: { flex: 1, color: '#FFFFFF', fontSize: 17, fontWeight: '800', lineHeight: 22 },
  unread: { backgroundColor: colors.brandGreen, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
  unreadText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  cardBody: { padding: 16, gap: 12 },
  teacher: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  teacherText: { flex: 1 },
  teacherName: { fontSize: 15, fontWeight: '700', color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  nextLive: { backgroundColor: colors.liveSoft },
  nextText: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.primaryDark },
  nextTextLive: { color: colors.live },
  preview: { fontSize: 13, color: colors.textSecondary },
  qa: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  qaIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
