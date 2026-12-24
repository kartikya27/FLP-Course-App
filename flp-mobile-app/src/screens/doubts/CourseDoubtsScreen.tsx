import { BookOpen, MessageCircleQuestion, MessageSquare, Plus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useCourseDoubts } from '../../api/hooks';
import type { DoubtItem } from '../../api/types';
import { plural, timeAgo } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { BottomBar } from '../../ui/BottomBar';
import { Button } from '../../ui/Button';
import { Segmented } from '../../ui/Segmented';
import { ListSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorView } from '../../ui/StateViews';
import { colors, radius, shadow } from '../../ui/theme';

type Filter = 'all' | 'mine';

function DoubtCard({ doubt, onPress }: { doubt: DoubtItem; onPress: () => void }) {
  const answered = doubt.status === 'answered';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${doubt.title}, ${answered ? 'answered' : 'open'}, ${plural(
        doubt.replyCount,
        'reply',
        'replies',
      )}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={[styles.stripe, answered ? styles.stripeAnswered : styles.stripeOpen]} />
      <View style={styles.cardBody}>
        <View style={styles.cardTop}>
          <Badge label={answered ? 'ANSWERED' : 'OPEN'} tone={answered ? 'success' : 'warning'} />
          {doubt.isMine ? <Badge label="YOURS" tone="primary" /> : null}
        </View>
        <Text style={styles.title}>{doubt.title}</Text>
        <Text numberOfLines={2} style={styles.preview}>
          {doubt.bodyPreview}
        </Text>
        {doubt.lesson ? (
          <View style={styles.lesson}>
            <BookOpen size={12} color={colors.primary} />
            <Text numberOfLines={1} style={styles.lessonText}>
              {doubt.lesson.title}
            </Text>
          </View>
        ) : null}
        <View style={styles.footer}>
          <Avatar name={doubt.author.displayName} size={22} staff={doubt.author.isStaff} />
          <Text style={styles.meta} numberOfLines={1}>
            {doubt.isMine ? 'You' : doubt.author.displayName} · {timeAgo(doubt.lastActivityAt)}
          </Text>
          <View style={styles.replies}>
            <MessageSquare size={14} color={colors.muted} />
            <Text style={styles.meta}>{doubt.replyCount}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

export function CourseDoubtsScreen({ navigation, route }: AppScreenProps<'CourseDoubts'>) {
  const { courseId, courseTitle } = route.params;
  const [filter, setFilter] = useState<Filter>('all');
  const doubts = useCourseDoubts(courseId, filter);

  useEffect(() => {
    navigation.setOptions({ title: 'Course Q&A' });
  }, [navigation]);

  return (
    <View style={styles.fill}>
      <View style={styles.header}>
        <Text numberOfLines={1} style={styles.course}>
          {courseTitle}
        </Text>
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All doubts' },
            { value: 'mine', label: 'My doubts' },
          ]}
        />
      </View>
      {doubts.isPending ? (
        <View style={styles.list}>
          <ListSkeleton rows={3} variant="card" />
        </View>
      ) : doubts.isError ? (
        <ErrorView onRetry={() => doubts.refetch()} />
      ) : (
        <FlatList
          data={doubts.data}
          keyExtractor={d => d.id}
          contentContainerStyle={styles.list}
          refreshing={doubts.isRefetching}
          onRefresh={() => {
            doubts.refetch();
          }}
          renderItem={({ item }) => (
            <DoubtCard doubt={item} onPress={() => navigation.navigate('Doubt', { id: item.id, courseId })} />
          )}
          ListEmptyComponent={
            <EmptyState
              icon={MessageCircleQuestion}
              title={filter === 'mine' ? "You haven't asked anything yet" : 'No doubts yet'}
              message="Stuck on something? Ask — your question helps other students too."
            />
          }
        />
      )}
      <BottomBar>
        <Button
          title="Ask a doubt"
          icon={Plus}
          onPress={() => navigation.navigate('AskDoubt', { courseId, courseTitle })}
          style={styles.askButton}
        />
      </BottomBar>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  header: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  course: { fontSize: 14, color: colors.textSecondary, fontWeight: '700' },
  list: { padding: 20, flexGrow: 1 },
  card: {
    flexDirection: 'row',
    marginBottom: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadow.card,
  },
  pressed: { opacity: 0.85 },
  stripe: { width: 4 },
  stripeAnswered: { backgroundColor: colors.brandGreen },
  stripeOpen: { backgroundColor: colors.accent },
  cardBody: { flex: 1, padding: 14, gap: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 16, fontWeight: '800', color: colors.text, lineHeight: 21 },
  preview: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  lesson: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  lessonText: { fontSize: 12, color: colors.primary, fontWeight: '700', flexShrink: 1 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  meta: { fontSize: 12, color: colors.muted, flexShrink: 1 },
  replies: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' },
  askButton: { marginTop: 0 },
});
