import { useFocusEffect } from '@react-navigation/native';
import {
  Bell,
  BellOff,
  CalendarClock,
  CreditCard,
  Megaphone,
  MessageCircle,
  MessageCircleQuestion,
  XCircle,
  type LucideIcon,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Linking, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useMarkNotificationsRead, useNotifications, type AppNotification } from '../../api/hooks';
import { timeAgo } from '../../lib/format';
import { notificationTarget, openTarget } from '../../lib/notification-target';
import { askNotificationPermission, notificationsAllowed } from '../../lib/push';
import type { AppScreenProps } from '../../navigation/types';
import { ListSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorView } from '../../ui/StateViews';
import { colors, radius } from '../../ui/theme';

const ICONS: Record<string, LucideIcon> = {
  announcement: Megaphone,
  batch_message: MessageCircle,
  class_scheduled: CalendarClock,
  class_reminder: CalendarClock,
  class_rescheduled: CalendarClock,
  class_cancelled: XCircle,
  doubt_reply: MessageCircleQuestion,
  payment: CreditCard,
};

// Everything FLP has told this student: class reminders, teacher messages, answers, payments.
export function NotificationsScreen({ navigation }: AppScreenProps<'Notifications'>) {
  const list = useNotifications();
  const markRead = useMarkNotificationsRead();
  const [allowed, setAllowed] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      notificationsAllowed().then(setAllowed);
    }, []),
  );

  // Opening the page counts as seeing them; the dots stay until the next visit.
  const unread = (list.data ?? []).filter(n => !n.isRead).length;
  const { mutate } = markRead;
  useEffect(() => {
    if (unread) mutate(undefined);
  }, [unread, mutate]);

  const open = (n: AppNotification) => {
    const target = notificationTarget(n.data);
    if (target) openTarget(navigation, target);
  };

  if (list.isPending) return <ListSkeleton rows={6} />;
  if (list.isError) return <ErrorView onRetry={() => list.refetch()} />;

  return (
    <FlatList
      data={list.data}
      keyExtractor={n => n.id}
      contentContainerStyle={list.data.length ? styles.content : styles.emptyContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await list.refetch();
            setRefreshing(false);
          }}
        />
      }
      ListHeaderComponent={
        allowed ? undefined : (
          <View style={styles.permission}>
            <BellOff size={20} color={colors.accent} />
            <View style={styles.permissionText}>
              <Text style={styles.permissionTitle}>Notifications are off</Text>
              <Text style={styles.permissionBody}>Turn them on to hear about classes and messages from your teacher.</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                const granted = await askNotificationPermission();
                if (!granted) await Linking.openSettings();
                setAllowed(await notificationsAllowed());
              }}
              style={styles.permissionButton}
            >
              <Text style={styles.permissionButtonText}>Turn on</Text>
            </Pressable>
          </View>
        )
      }
      ListEmptyComponent={
        <EmptyState icon={Bell} title="No notifications yet" message="Class reminders, teacher messages and answers to your doubts will show up here." />
      }
      renderItem={({ item }) => {
        const Icon = ICONS[item.kind] ?? Bell;
        const target = notificationTarget(item.data);
        return (
          <Pressable
            accessibilityRole={target ? 'button' : 'text'}
            accessibilityLabel={`${item.isRead ? '' : 'Unread. '}${item.title}. ${item.body}`}
            onPress={() => open(item)}
            disabled={!target}
            style={({ pressed }) => [styles.row, !item.isRead && styles.unreadRow, pressed && styles.pressed]}
          >
            <View style={styles.icon}>
              <Icon size={20} color={colors.primary} />
            </View>
            <View style={styles.body}>
              <View style={styles.titleRow}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                {!item.isRead ? <View style={styles.dot} /> : null}
              </View>
              <Text style={styles.text}>{item.body}</Text>
              <Text style={styles.time}>{timeAgo(item.createdAt)}</Text>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10 },
  emptyContent: { flexGrow: 1, padding: 16 },
  row: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  unreadRow: { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft },
  pressed: { opacity: 0.75 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  body: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  text: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  time: { fontSize: 12, color: colors.muted, marginTop: 2 },
  permission: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    marginBottom: 6,
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
  },
  permissionText: { flex: 1, gap: 2 },
  permissionTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  permissionBody: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
  permissionButton: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.accent },
  permissionButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
});
