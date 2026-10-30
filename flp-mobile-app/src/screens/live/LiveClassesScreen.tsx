import { Radio } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useLiveClasses } from '../../api/hooks';
import type { TabScreenProps } from '../../navigation/types';
import { Chip } from '../../ui/Chip';
import { LiveClassCard } from '../../ui/LiveClassCard';
import { Screen } from '../../ui/Screen';
import { EmptyState, ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, typography } from '../../ui/theme';

export function LiveClassesScreen({ navigation }: TabScreenProps<'Live'>) {
  const [scope, setScope] = useState<'upcoming' | 'past'>('upcoming');
  const live = useLiveClasses(scope);

  return (
    <Screen padded={false} background={colors.background}>
      <View style={styles.header}>
        <Text style={typography.display}>Live classes</Text>
        <View style={styles.tabs}>
          <Chip label="Upcoming" selected={scope === 'upcoming'} onPress={() => setScope('upcoming')} />
          <Chip label="Past" selected={scope === 'past'} onPress={() => setScope('past')} />
        </View>
      </View>
      {live.isPending ? (
        <LoadingView />
      ) : live.isError ? (
        <ErrorView onRetry={() => live.refetch()} />
      ) : (
        <FlatList
          data={live.data}
          keyExtractor={c => c.id}
          contentContainerStyle={styles.list}
          refreshing={live.isRefetching}
          onRefresh={() => live.refetch()}
          renderItem={({ item }) => (
            <LiveClassCard liveClass={item} onPress={() => navigation.navigate('LiveClass', { id: item.id })} />
          )}
          ListEmptyComponent={
            <EmptyState
              icon={Radio}
              title={scope === 'upcoming' ? 'No live classes scheduled' : 'No past classes yet'}
              message={
                scope === 'upcoming'
                  ? 'New live classes will show up here as soon as they are scheduled.'
                  : 'Classes you attend will be listed here.'
              }
            />
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 20, gap: 14 },
  tabs: { flexDirection: 'row', gap: 8 },
  list: { padding: 20, flexGrow: 1 },
});
