import {
  BookOpen,
  CalendarClock,
  Check,
  MessageCircleQuestion,
  Video as VideoIcon,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlpMark } from '../../brand/FlpLogo';
import { formatPrice } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Gradient } from '../../ui/Gradient';
import { colors, radius } from '../../ui/theme';

// Little squares around the tick, in the logo's colours.
const CONFETTI = [
  { top: 8, left: 18, size: 10, color: colors.brandGreen, rotate: '20deg' },
  { top: 0, left: 118, size: 8, color: '#FBBF24', rotate: '45deg' },
  { top: 34, left: 150, size: 12, color: '#FFFFFF', rotate: '12deg' },
  { top: 120, left: 156, size: 9, color: colors.brandGreen, rotate: '60deg' },
  { top: 140, left: 14, size: 11, color: '#FBBF24', rotate: '30deg' },
  { top: 76, left: 0, size: 7, color: '#FFFFFF', rotate: '0deg' },
];

function NextStep({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepIcon}>
        <Icon size={16} color={colors.primary} />
      </View>
      <Text style={styles.stepText}>{text}</Text>
    </View>
  );
}

export function PaymentSuccessScreen({ navigation, route }: AppScreenProps<'PaymentSuccess'>) {
  const item = route.params;
  const isCourse = item.kind === 'course';
  const insets = useSafeAreaInsets();
  const pop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.spring(pop, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [pop]);

  const primary = isCourse
    ? { title: 'Start learning', onPress: () => navigation.replace('CoursePlayer', { slug: item.slug }) }
    : { title: 'View class', onPress: () => navigation.replace('LiveClass', { id: item.liveClassId }) };
  const secondary = isCourse
    ? { title: 'Go to My Courses', onPress: () => navigation.navigate('Tabs', { screen: 'MyCourses' }) }
    : { title: 'Back to home', onPress: () => navigation.navigate('Tabs', { screen: 'Home' }) };

  return (
    <Gradient from={colors.primaryDeep} to={colors.primary} direction="vertical" style={styles.fill}>
      <StatusBar barStyle="light-content" />
      <View style={styles.watermark} pointerEvents="none">
        <FlpMark size={260} />
      </View>
      <View style={[styles.top, { paddingTop: insets.top + 40 }]}>
        <View style={styles.burst}>
          {CONFETTI.map((c, i) => (
            <View
              key={i}
              style={[
                styles.confetti,
                {
                  top: c.top,
                  left: c.left,
                  width: c.size,
                  height: c.size,
                  backgroundColor: c.color,
                  transform: [{ rotate: c.rotate }],
                },
              ]}
            />
          ))}
          <Animated.View style={[styles.tickRing, { transform: [{ scale: pop }] }]}>
            <View style={styles.tick}>
              <Check size={44} color="#FFFFFF" strokeWidth={3} />
            </View>
          </Animated.View>
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {isCourse ? "You're enrolled!" : "You're booked!"}
        </Text>
        <Text style={styles.item}>{item.title}</Text>
        <View style={styles.paid}>
          <Text style={styles.paidText}>
            {item.pricePaise === 0 ? 'Free enrolment' : `${formatPrice(item.pricePaise)} paid`}
          </Text>
        </View>
      </View>

      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <Text style={styles.sheetTitle}>What's next</Text>
        {isCourse ? (
          <>
            <NextStep icon={BookOpen} text="Every lesson is unlocked. Your progress saves as you go." />
            <NextStep icon={MessageCircleQuestion} text="Stuck on something? Ask in the course Q&A." />
          </>
        ) : (
          <>
            <NextStep icon={CalendarClock} text="The class is in your Live tab." />
            <NextStep icon={VideoIcon} text="A Join button appears 10 minutes before it starts." />
          </>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={primary.title}
          onPress={primary.onPress}
          style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
        >
          <Text style={styles.primaryText}>{primary.title}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={secondary.title}
          onPress={secondary.onPress}
          style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
        >
          <Text style={styles.secondaryText}>{secondary.title}</Text>
        </Pressable>
      </View>
    </Gradient>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  watermark: { position: 'absolute', right: -70, top: 40, opacity: 0.08 },
  top: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  burst: { width: 170, height: 160, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  confetti: { position: 'absolute', borderRadius: 2 },
  tickRing: {
    width: 116,
    height: 116,
    borderRadius: 58,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tick: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: '#FFFFFF', fontSize: 30, fontWeight: '800', textAlign: 'center', letterSpacing: -0.5 },
  item: {
    color: colors.onPrimaryMuted,
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 23,
  },
  paid: {
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(93,185,149,0.22)',
  },
  paidText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    gap: 12,
  },
  sheetTitle: { fontSize: 13, fontWeight: '800', color: colors.muted, letterSpacing: 0.6, textTransform: 'uppercase' },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { flex: 1, fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  primary: {
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  primaryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  secondary: { height: 44, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.85 },
});
