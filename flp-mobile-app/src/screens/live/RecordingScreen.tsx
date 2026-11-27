import { PlayCircle } from 'lucide-react-native';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRecordingPlayback } from '../../api/hooks';
import { ApiError } from '../../lib/api-error';
import type { AppScreenProps } from '../../navigation/types';
import { ErrorView, LoadingView } from '../../ui/StateViews';
import { colors } from '../../ui/theme';
import { VideoPlayer } from '../../ui/VideoPlayer';

// A recorded live class, played from FLP's own video storage.
export function RecordingScreen({ navigation, route }: AppScreenProps<'Recording'>) {
  const { id, title } = route.params;
  const playback = useRecordingPlayback(id);

  useEffect(() => {
    navigation.setOptions({ title: 'Class recording' });
  }, [navigation]);

  return (
    <SafeAreaView style={styles.fill} edges={['bottom']}>
      {playback.isPending ? (
        <LoadingView />
      ) : playback.isError ? (
        <ErrorView
          message={playback.error instanceof ApiError ? playback.error.message : undefined}
          onRetry={() => playback.refetch()}
        />
      ) : (
        <>
          <VideoPlayer uri={playback.data.url} headers={playback.data.headers} title={title} onError={() => playback.refetch()} />
          <View style={styles.body}>
            <View style={styles.tag}>
              <PlayCircle size={14} color={colors.brandGreen} />
              <Text style={styles.tagText}>Recorded live class</Text>
            </View>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.note}>Watch it as often as you like. Use the speed button to go faster.</Text>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface },
  body: { padding: 20, gap: 8 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tagText: { fontSize: 12, fontWeight: '700', color: colors.brandGreen },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, lineHeight: 28 },
  note: { fontSize: 14, color: colors.textSecondary },
});
