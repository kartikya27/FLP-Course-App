import { BookOpen, CalendarClock, Clock, PlayCircle, User, Users, Video as VideoIcon } from 'lucide-react-native';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useJoinLiveClass, useLiveClass } from '../../api/hooks';
import { ApiError } from '../../lib/api-error';
import { formatDuration, formatIstDateTime, formatIstTime, formatPrice, startsIn } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { AttendanceCard } from '../../ui/AttendanceCard';
import { Button } from '../../ui/Button';
import { LiveStatusBadge } from '../../ui/LiveClassCard';
import { ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, radius, typography } from '../../ui/theme';

// The live class page: details, countdown, joining (in the Zoom app until the in-app room is added),
// and the class recording afterwards.
export function LiveClassScreen({ navigation, route }: AppScreenProps<'LiveClass'>) {
  const { id } = route.params;
  const liveClass = useLiveClass(id);
  const join = useJoinLiveClass(id);

  if (liveClass.isPending) return <LoadingView />;
  if (liveClass.isError) return <ErrorView onRetry={() => liveClass.refetch()} />;
  const c = liveClass.data;

  const countdown = c.status === 'scheduled' ? startsIn(c.startsAt) : null;
  const joinError = join.error instanceof ApiError ? join.error.message : join.isError ? 'Could not join. Please try again.' : null;

  let hint: string | null = null;
  if (c.hasAccess && !c.canJoin) {
    if (c.status === 'cancelled') hint = 'This class was cancelled.';
    else if (c.status === 'ended') hint = c.recordings?.length ? 'This class has ended. Watch the recording above.' : 'This class has ended.';
    else hint = 'Joining opens 10 minutes before the class.';
  } else if (c.canJoin) {
    hint = `You can join until ${formatIstTime(c.endsAt)}, when the class ends.`;
  }

  const joinClass = () =>
    join.mutate(undefined, {
      onSuccess: info => {
        if (info.joinUrl) Linking.openURL(info.joinUrl).catch(() => undefined);
      },
    });
  const recordings = c.recordings ?? [];

  return (
    <SafeAreaView style={styles.fill} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <LiveStatusBadge liveClass={c} />
          <Text style={styles.heroTitle}>{c.title}</Text>
          {countdown ? <Text style={styles.countdown}>Starts {countdown}</Text> : null}
          <View style={styles.heroIcon}>
            <VideoIcon size={28} color="#FFFFFF" />
          </View>
        </View>

        <View style={styles.facts}>
          <View style={styles.fact}>
            <CalendarClock size={18} color={colors.primary} />
            <Text style={styles.factText}>{formatIstDateTime(c.startsAt)} IST</Text>
          </View>
          <View style={styles.fact}>
            <Clock size={18} color={colors.primary} />
            <Text style={styles.factText}>
              {c.durationMinutes} min · ends {formatIstTime(c.endsAt)}
            </Text>
          </View>
          <View style={styles.fact}>
            <User size={18} color={colors.primary} />
            <Text style={styles.factText}>
              {c.teacher?.fullName ?? c.instructorName}
              {c.teacher?.headline ? <Text style={styles.factMuted}>{`\n${c.teacher.headline}`}</Text> : null}
            </Text>
          </View>
          {c.batch ? (
            <View style={styles.fact}>
              <Users size={18} color={colors.primary} />
              <Text style={styles.factText}>Batch class: {c.batch.name}</Text>
            </View>
          ) : null}
          {c.course ? (
            <View style={styles.fact}>
              <BookOpen size={18} color={colors.primary} />
              <Text style={styles.factText}>Part of "{c.course.title}"</Text>
            </View>
          ) : null}
        </View>

        {c.attendance && c.status !== 'cancelled' ? <AttendanceCard classId={c.id} attendance={c.attendance} /> : null}

        {recordings.length ? (
          <View style={styles.recordings}>
            <Text style={[typography.heading, styles.heading]}>Class recording</Text>
            {recordings.map((r, i) => (
              <Pressable
                key={r.id}
                accessibilityRole="button"
                accessibilityLabel={`Watch recording${recordings.length > 1 ? ` part ${i + 1}` : ''}`}
                onPress={() => navigation.navigate('Recording', { id: r.id, title: c.title })}
                style={styles.recording}
              >
                <PlayCircle size={34} color={colors.brandGreen} />
                <View style={styles.recordingText}>
                  <Text style={styles.recordingTitle}>Watch recording{recordings.length > 1 ? ` (part ${i + 1})` : ''}</Text>
                  <Text style={styles.factMuted}>
                    {r.durationSeconds ? formatDuration(r.durationSeconds) : 'Full class'}
                    {r.startedAt ? `, ${formatIstDateTime(r.startedAt)}` : ''}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={[typography.heading, styles.heading]}>About this class</Text>
        <Text style={typography.text}>{c.description}</Text>

        {join.isSuccess && !join.data.joinUrl ? (
          <View accessibilityRole="alert" style={[styles.notice, styles.okNotice]}>
            <Text style={styles.okText}>
              You're cleared to join. Open Zoom and enter meeting {join.data.meetingNumber}
              {join.data.passcode ? ` with passcode ${join.data.passcode}` : ''}.
            </Text>
          </View>
        ) : null}
        {joinError ? (
          <View accessibilityRole="alert" style={styles.notice}>
            <Text style={styles.noticeText}>{joinError}</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {c.hasAccess ? (
          <>
            <Button
              title="Join class"
              icon={VideoIcon}
              disabled={!c.canJoin}
              loading={join.isPending}
              onPress={joinClass}
              style={styles.footerButton}
            />
            {hint ? <Text style={styles.hint}>{hint}</Text> : null}
          </>
        ) : c.course ? (
          <>
            <Text style={styles.hint}>Included with the course "{c.course.title}".</Text>
            <Button
              title="View course"
              onPress={() => navigation.navigate('CourseDetail', { slug: c.course!.slug })}
              style={styles.footerButton}
            />
          </>
        ) : c.pricePaise !== null && c.status !== 'cancelled' && c.status !== 'ended' ? (
          <Button
            title={c.pricePaise === 0 ? 'Book for free' : `Book for ${formatPrice(c.pricePaise)}`}
            onPress={() =>
              navigation.navigate('Checkout', {
                kind: 'live',
                liveClassId: c.id,
                title: c.title,
                pricePaise: c.pricePaise!,
              })
            }
            style={styles.footerButton}
          />
        ) : (
          <Text style={styles.hint}>This class can no longer be booked.</Text>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface },
  content: { padding: 20, paddingBottom: 32 },
  hero: {
    backgroundColor: colors.primaryDeep,
    borderRadius: radius.xl,
    padding: 20,
    gap: 10,
    overflow: 'hidden',
    minHeight: 170,
    justifyContent: 'flex-end',
  },
  heroTitle: { fontSize: 22, fontWeight: '800', color: '#FFFFFF', lineHeight: 28 },
  countdown: { fontSize: 14, color: colors.onPrimaryMuted, fontWeight: '600' },
  heroIcon: {
    position: 'absolute',
    top: 18,
    right: 18,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  facts: { marginTop: 18, gap: 12 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  factText: { fontSize: 15, color: colors.text, flex: 1 },
  factMuted: { fontSize: 13, color: colors.textSecondary },
  recordings: { marginTop: 8 },
  recording: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.brandGreenSoft,
    marginBottom: 8,
  },
  recordingText: { flex: 1 },
  recordingTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  heading: { marginTop: 24, marginBottom: 8 },
  notice: { marginTop: 20, padding: 14, borderRadius: radius.md, backgroundColor: colors.accentSoft },
  noticeText: { fontSize: 14, color: '#92400E', fontWeight: '600', lineHeight: 20 },
  okNotice: { backgroundColor: colors.successSoft },
  okText: { fontSize: 14, color: colors.success, fontWeight: '600', lineHeight: 20 },
  footer: { padding: 20, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border, gap: 8 },
  footerButton: { marginTop: 0 },
  hint: { fontSize: 13, color: colors.textSecondary, textAlign: 'center' },
});
