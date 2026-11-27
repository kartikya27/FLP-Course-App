import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { createMMKV } from 'react-native-mmkv';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { queryKeys, savePushToken } from '../api/hooks';
import { notificationTarget, openTarget } from '../lib/notification-target';
import { askNotificationPermission, currentPushToken, listenForPushes, type PushData } from '../lib/push';
import type { AppStackParamList } from '../navigation/types';
import { useSession } from '../state/session';
import { colors, radius, shadow } from './theme';

const prefs = createMMKV({ id: 'flp-prefs' });
const ASKED = 'askedNotificationPermission';
const BANNER_MS = 4500;

type Banner = { title: string; body: string; data: PushData };

// Once signed in: asks to allow notifications (once), gives the API this phone's push address,
// shows pushes that arrive while the app is open, opens the right screen when one is tapped, and
// signs out at once when the account is signed in on another phone.
export function PushManager({ navigation }: { navigation: NavigationContainerRefWithCurrent<AppStackParamList> }) {
  const ready = useSession(s => s.status === 'ready');
  const client = useQueryClient();
  const insets = useSafeAreaInsets();
  const [banner, setBanner] = useState<Banner | null>(null);
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const open = (data: PushData) => {
      const target = notificationTarget(data);
      if (!target || !navigation.isReady()) return;
      openTarget(navigation, target);
    };

    (async () => {
      if (!prefs.getBoolean(ASKED)) {
        prefs.set(ASKED, true);
        await askNotificationPermission();
      }
      const token = await currentPushToken();
      if (token && !cancelled) await savePushToken(token).catch(() => {});
    })();

    const stop = listenForPushes({
      onForeground(data, title, body) {
        if (data.kind === 'session_replaced') {
          useSession
            .getState()
            .sessionReplaced('You were signed out because your account was signed in on another phone.')
            .catch(() => {});
          return;
        }
        client.invalidateQueries({ queryKey: queryKeys.notifications });
        if (data.screen === 'Batch' && data.batchId) client.invalidateQueries({ queryKey: queryKeys.batchMessages(data.batchId) });
        if (title) setBanner({ title, body: body ?? '', data });
      },
      onOpened(data) {
        client.invalidateQueries({ queryKey: queryKeys.notifications });
        open(data);
      },
      onToken(token) {
        savePushToken(token).catch(() => {});
      },
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [ready, client, navigation]);

  useEffect(() => {
    if (!banner) return;
    Animated.spring(slide, { toValue: 1, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(slide, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setBanner(null));
    }, BANNER_MS);
    return () => clearTimeout(timer);
  }, [banner, slide]);

  if (!banner) return null;
  return (
    <Animated.View
      style={[
        styles.wrap,
        { top: insets.top + 8, opacity: slide, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }] },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${banner.title}. ${banner.body}`}
        onPress={() => {
          const target = notificationTarget(banner.data);
          setBanner(null);
          if (target && navigation.isReady()) openTarget(navigation, target);
          else if (navigation.isReady()) navigation.navigate('Notifications');
        }}
        style={styles.banner}
      >
        <View style={styles.icon}>
          <Bell size={18} color={colors.primary} />
        </View>
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {banner.title}
          </Text>
          <Text style={styles.body} numberOfLines={2}>
            {banner.body}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12 },
  banner: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontWeight: '700', color: colors.text },
  body: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
});
