import { MessageCircleQuestion, MessageSquare, Plus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCourseDoubts } from '../../api/hooks';
import type { DoubtItem } from '../../api/types';
import { timeAgo } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { EmptyState, ErrorView, LoadingView } from '../../ui/StateViews';
import { colors } from '../../ui/theme';

function DoubtCard({ doubt, onPress }: { doubt: DoubtItem; onPress: () => void }) {
  return (
    <Card accessibilityLabel={doubt.title} onPress={onPress} style={styles.card}>
      <View style={styles.cardTop}>
        <Badge label={doubt.status === 'answered' ? 'ANSWERED' : 'OPEN'} tone={doubt.status === 'answered' ? 'success' : 'warning'} />
        {doubt.lesson ? (
          <Text numberOfLines={1} style={styles.lesson}>
            {doubt.lesson.title}
          </Text>
        ) : null}
      </View>
      <Text style={styles.title}>{doubt.title}</Text>
      <Text numberOfLines={2} style={styles.preview}>
        {doubt.bodyPreview}
      </Text>
      <View style={styles.footer}>
        <Avatar name={doubt.author.displayName} size={24} staff={doubt.author.isStaff} />
        <Text style={styles.meta}>
          {doubt.isMine ? 'You' : doubt.author.displayName} · {timeAgo(doubt.lastActivityAt)}
        </Text>
        <View style={styles.replies}>
          <MessageSquare size={14} color={colors.muted} />
          <Text style={styles.meta}>{doubt.replyCount}</Text>
        </View>
      </View>
    </Card>
  );
}

export function CourseDoubtsScreen({ navigation, route }: AppScreenProps<'CourseDoubts'>) {
  const { courseId, courseTitle } = route.params;
  const [filter, setFilter] = useState<'all' | 'mine'>('all');
  const doubts = useCourseDoubts(courseId, filter);

  useEffect(() => {
    navigation.setOptions({ title: 'Course Q&A' });
  }, [navigation]);

  return (
    <SafeAreaView style={styles.fill} edges={['bottom']}>
      <View style={styles.header}>
        <Text numberOfLines={1} style={styles.course}>
          {courseTitle}
        </Text>
        <View style={styles.filters}>
          <Chip label="All doubts" selected={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label="My doubts" selected={filter === 'mine'} onPress={() => setFilter('mine')} />
        </View>
      </View>
      {doubts.isPending ? (
        <LoadingView />
      ) : doubts.isError ? (
        <ErrorView onRetry={() => doubts.refetch()} />
      ) : (
        <FlatList
          data={doubts.data}
          keyExtractor={d => d.id}
          contentContainerStyle={styles.list}
          refreshing={doubts.isRefetching}
          onRefresh={() => doubts.refetch()}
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
      <View style={styles.askBar}>
        <Button
          title="Ask a doubt"
          icon={Plus}
          onPress={() => navigation.navigate('AskDoubt', { courseId, courseTitle })}
          style={styles.askButton}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 20, paddingTop: 8, gap: 12 },
  course: { fontSize: 14, color: colors.textSecondary, fontWeight: '600' },
  filters: { flexDirection: 'row', gap: 8 },
  list: { padding: 20, flexGrow: 1 },
  card: { padding: 14, gap: 6, marginBottom: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lesson: { flex: 1, fontSize: 12, color: colors.primary, fontWeight: '600' },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  preview: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  meta: { fontSize: 12, color: colors.muted },
  replies: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' },
  askBar: { paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  askButton: { marginTop: 0 },
});
