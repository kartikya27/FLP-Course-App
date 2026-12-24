import {
  BookOpen,
  Info,
  LifeBuoy,
  LogOut,
  Mail,
  MessageCircleQuestion,
  MessagesSquare,
  PenLine,
  Receipt,
  Bell,
  Trash2,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../lib/api-error';
import { useMyBatches, useMyCourses } from '../../api/hooks';
import { FlpMark } from '../../brand/FlpLogo';
import { APP_VERSION } from '../../config/app';
import { formatPhone, plural } from '../../lib/format';
import type { TabScreenProps } from '../../navigation/types';
import { useSession } from '../../state/session';
import { Avatar } from '../../ui/Avatar';
import { Gradient } from '../../ui/Gradient';
import { ListRow } from '../../ui/ListRow';
import { PageHeader } from '../../ui/PageHeader';
import { Screen } from '../../ui/Screen';
import { colors, radius, shadow } from '../../ui/theme';

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title}</Text>
      <View style={styles.groupCard}>{children}</View>
    </View>
  );
}

const Divider = () => <View style={styles.divider} />;

function Stat({ value, label, accessibilityLabel }: { value: string; label: string; accessibilityLabel?: string }) {
  return (
    <View accessible accessibilityLabel={accessibilityLabel} style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function AccountScreen({ navigation }: TabScreenProps<'Account'>) {
  const profile = useSession(s => s.profile);
  const signOut = useSession(s => s.signOut);
  const deleteAccount = useSession(s => s.deleteAccount);
  const [deleting, setDeleting] = useState(false);
  const courses = useMyCourses();
  const batches = useMyBatches();

  const courseCount = courses.data?.length;
  const batchCount = batches.data?.length;
  const lessonsDone = courses.data?.reduce((sum, m) => sum + m.progress.completedLessons, 0);
  const unread = (batches.data ?? []).reduce((sum, b) => sum + b.unreadCount, 0);

  const confirmLogOut = () =>
    Alert.alert('Log out?', "You'll need an OTP to log in again.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: signOut },
    ]);

  const removeAccount = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
    } catch (err) {
      setDeleting(false);
      Alert.alert(
        'Could not delete your account',
        err instanceof ApiError && err.status !== 0 ? err.message : 'Check your connection and try again.',
      );
    }
  };

  // Google Play: students can delete their account from the app. Asked twice: it can't be undone.
  const confirmDelete = () => {
    if (deleting) return;
    Alert.alert(
      'Delete your account?',
      'Your profile, course access, progress, batch places and messages are removed for good. Receipts of past payments are kept, without your name or number, as the law requires.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () =>
            Alert.alert('This cannot be undone', 'Delete your FLP account now?', [
              { text: 'Keep my account', style: 'cancel' },
              { text: 'Delete account', style: 'destructive', onPress: removeAccount },
            ]),
        },
      ],
    );
  };

  return (
    <Screen
      scroll
      background={colors.background}
      refreshing={courses.isRefetching || batches.isRefetching}
      onRefresh={() => {
        courses.refetch();
        batches.refetch();
      }}
    >
      <PageHeader title="Account" />

      <Gradient from={colors.primaryDeep} to={colors.primary} style={styles.profile}>
        <View style={styles.watermark} pointerEvents="none">
          <FlpMark size={150} />
        </View>
        <View style={styles.profileTop}>
          <View style={styles.avatarRing}>
            <Avatar name={profile?.fullName ?? null} size={62} />
          </View>
          <View style={styles.profileText}>
            <Text style={styles.name} numberOfLines={1}>
              {profile?.fullName}
            </Text>
            {profile?.phone ? <Text style={styles.detail}>{formatPhone(profile.phone)}</Text> : null}
            {profile?.email ? (
              <Text style={styles.detail} numberOfLines={1}>
                {profile.email}
              </Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add your email"
                onPress={() => navigation.navigate('EditProfile')}
                hitSlop={6}
              >
                <View style={styles.addEmail}>
                  <Mail size={13} color={colors.brandGreen} />
                  <Text style={styles.addEmailText}>Add your email</Text>
                </View>
              </Pressable>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
            onPress={() => navigation.navigate('EditProfile')}
            hitSlop={8}
            style={styles.edit}
          >
            <PenLine size={16} color="#FFFFFF" />
          </Pressable>
        </View>
        <View style={styles.stats}>
          <Stat
            value={courseCount === undefined ? '–' : String(courseCount)}
            label="Courses"
            accessibilityLabel={courseCount === undefined ? undefined : plural(courseCount, 'course')}
          />
          <View style={styles.statDivider} />
          <Stat
            value={batchCount === undefined ? '–' : String(batchCount)}
            label="Batches"
            accessibilityLabel={batchCount === undefined ? undefined : plural(batchCount, 'batch', 'batches')}
          />
          <View style={styles.statDivider} />
          <Stat
            value={lessonsDone === undefined ? '–' : String(lessonsDone)}
            label="Lessons done"
            accessibilityLabel={lessonsDone === undefined ? undefined : `${plural(lessonsDone, 'lesson')} done`}
          />
        </View>
      </Gradient>

      <Group title="Learning">
        <ListRow
          icon={BookOpen}
          title="My courses"
          subtitle="Continue where you left off"
          onPress={() => navigation.navigate('MyCourses')}
        />
        <Divider />
        <ListRow
          icon={MessagesSquare}
          title="My batches"
          subtitle="Live batch classes and your teacher chat"
          iconColor={colors.success}
          iconBackground={colors.brandGreenSoft}
          right={
            unread ? (
              <View style={styles.unread}>
                <Text style={styles.unreadText}>{unread > 9 ? '9+' : unread}</Text>
              </View>
            ) : null
          }
          onPress={() => navigation.navigate('Batches')}
        />
        <Divider />
        <ListRow
          icon={MessageCircleQuestion}
          title="Course Q&A"
          subtitle="Your doubts and answers"
          onPress={() => navigation.navigate('DoubtsHome')}
        />
        <Divider />
        <ListRow
          icon={Bell}
          title="Notifications"
          subtitle="Class reminders and messages"
          onPress={() => navigation.navigate('Notifications')}
        />
      </Group>

      <Group title="Payments">
        <ListRow
          icon={Receipt}
          title="Purchase history"
          subtitle="Orders and payments"
          iconColor="#B45309"
          iconBackground={colors.accentSoft}
          onPress={() => navigation.navigate('Orders')}
        />
      </Group>

      <Group title="Support">
        <ListRow
          icon={LifeBuoy}
          title="Help & support"
          subtitle="FAQs and ways to reach us"
          onPress={() => navigation.navigate('Help')}
        />
        <Divider />
        <ListRow icon={Info} title="About FLP Worldwide" onPress={() => navigation.navigate('About')} />
      </Group>

      <View style={[styles.groupCard, styles.logout]}>
        <ListRow icon={LogOut} title="Log out" tone="danger" onPress={confirmLogOut} />
        <Divider />
        <ListRow
          icon={Trash2}
          title="Delete account"
          subtitle="Remove your account and data"
          tone="danger"
          onPress={confirmDelete}
          right={deleting ? <ActivityIndicator color={colors.danger} accessibilityLabel="Deleting account" /> : undefined}
        />
      </View>

      <Text style={styles.version}>Version {APP_VERSION}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { marginTop: 16, borderRadius: radius.xl, padding: 18, overflow: 'hidden', gap: 18 },
  watermark: { position: 'absolute', right: -36, top: -30, opacity: 0.1 },
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarRing: { padding: 3, borderRadius: 40, backgroundColor: '#FFFFFF' },
  profileText: { flex: 1, gap: 2 },
  name: { fontSize: 20, fontWeight: '800', color: '#FFFFFF' },
  detail: { fontSize: 14, color: colors.onPrimaryMuted },
  addEmail: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  addEmailText: { fontSize: 13, fontWeight: '700', color: colors.brandGreen },
  edit: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: radius.lg,
    paddingVertical: 12,
  },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: '800', color: '#FFFFFF' },
  statLabel: { fontSize: 12, color: colors.onPrimaryMuted, marginTop: 2, fontWeight: '600' },
  statDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.2)' },
  group: { marginTop: 22 },
  groupTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.muted,
    letterSpacing: 0.8,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  groupCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    ...shadow.card,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 50 },
  unread: {
    backgroundColor: colors.live,
    borderRadius: radius.pill,
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
  },
  unreadText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  logout: { marginTop: 22 },
  version: { textAlign: 'center', fontSize: 12, color: colors.muted, marginTop: 20 },
});
