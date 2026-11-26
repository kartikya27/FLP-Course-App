import { History, Radio } from 'lucide-react-native';
import { useState } from 'react';
import { SectionList, StyleSheet, Text, View } from 'react-native';
import { useLiveClasses } from '../../api/hooks';
import type { LiveClass } from '../../api/types';
import { dayLabel } from '../../lib/format';
import type { TabScreenProps } from '../../navigation/types';
import { LiveClassCard } from '../../ui/LiveClassCard';
import { PageHeader } from '../../ui/PageHeader';
import { Screen } from '../../ui/Screen';
import { Segmented } from '../../ui/Segmented';
import { ListSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorView } from '../../ui/StateViews';
import { colors } from '../../ui/theme';

type Scope = 'upcoming' | 'past';
interface Group {
  title: string;
  live?: boolean;
  data: LiveClass[];
}

// Classes on now come first, then one group per day (in the order the API sends them).
export function groupClasses(classes: LiveClass[], now: Date = new Date()): Group[] {
  const groups: Group[] = [];
  const live = classes.filter(c => c.status === 'live');
  if (live.length) groups.push({ title: 'Live now', live: true, data: live });
  for (const c of classes) {
    if (c.status === 'live') continue;
    const title = dayLabel(c.startsAt, now);
    const last = groups[groups.length - 1];
    if (last && !last.live && last.title === title) last.data.push(c);
    else groups.push({ title, data: [c] });
  }
  return groups;
}

export function LiveClassesScreen({ navigation }: TabScreenProps<'Live'>) {
  const [scope, setScope] = useState<Scope>('upcoming');
  const live = useLiveClasses(scope);

  return (
    <Screen padded={false} background={colors.background}>
      <View style={styles.header}>
        <PageHeader title="Live classes" subtitle="Join from your phone. Recordings stay here after class." />
        <View style={styles.tabs}>
          <Segmented<Scope>
            value={scope}
            onChange={setScope}
            options={[
              { value: 'upcoming', label: 'Upcoming' },
              { value: 'past', label: 'Past' },
            ]}
          />
        </View>
      </View>
      {live.isPending ? (
        <View style={styles.list}>
          <ListSkeleton rows={3} variant="card" />
        </View>
      ) : live.isError ? (
        <ErrorView onRetry={() => live.refetch()} />
      ) : (
        <SectionList
          sections={groupClasses(live.data)}
          keyExtractor={c => c.id}
          contentContainerStyle={styles.list}
          stickySectionHeadersEnabled={false}
          refreshing={live.isRefetching}
          onRefresh={() => {
            live.refetch();
          }}
          renderSectionHeader={({ section }) => (
            <View style={styles.groupHeader}>
              {section.live ? <View style={styles.liveDot} /> : null}
              <Text accessibilityRole="header" style={[styles.groupTitle, section.live && styles.groupTitleLive]}>
                {section.title}
              </Text>
            </View>
          )}
          renderItem={({ item }) => (
            <LiveClassCard liveClass={item} onPress={() => navigation.navigate('LiveClass', { id: item.id })} />
          )}
          ListEmptyComponent={
            scope === 'upcoming' ? (
              <EmptyState
                icon={Radio}
                title="No live classes scheduled"
                message="New live classes show up here as soon as they are scheduled."
                action="Browse courses"
                onAction={() => navigation.navigate('Courses', undefined)}
              />
            ) : (
              <EmptyState
                icon={History}
                title="No past classes yet"
                message="Classes you attend will be listed here with their recordings."
              />
            )
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 4 },
  tabs: { marginTop: 16 },
  list: { padding: 20, paddingTop: 8, flexGrow: 1 },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, marginBottom: 10 },
  groupTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  groupTitleLive: { color: colors.live },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.live },
});
