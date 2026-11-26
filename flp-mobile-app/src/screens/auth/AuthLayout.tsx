import { ArrowLeft, MessageCircleQuestion, PlayCircle, Radio, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlpLogo, FlpMark } from '../../brand/FlpLogo';
import { Gradient } from '../../ui/Gradient';
import { colors, radius } from '../../ui/theme';

const HIGHLIGHTS: Array<{ icon: LucideIcon; label: string }> = [
  { icon: Radio, label: 'Live classes' },
  { icon: PlayCircle, label: 'Recorded courses' },
  { icon: MessageCircleQuestion, label: 'Doubt support' },
];

// Login and sign-up pages: a branded blue top, and a white sheet with the form that moves up
// with the keyboard.
export function AuthLayout({
  heroTitle,
  heroSubtitle,
  title,
  subtitle,
  onBack,
  compact,
  children,
}: {
  heroTitle: string;
  heroSubtitle?: string;
  title: string;
  subtitle?: ReactNode;
  onBack?: () => void;
  // A shorter top for the second and later steps.
  compact?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        <Gradient
          from={colors.primaryDeep}
          to={colors.primary}
          style={[styles.hero, compact && styles.heroCompact, { paddingTop: insets.top + 16 }]}
        >
          <View style={styles.watermark} pointerEvents="none">
            <FlpMark size={compact ? 170 : 230} />
          </View>
          <View style={styles.heroTop}>
            {onBack ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Go back"
                onPress={onBack}
                hitSlop={10}
                style={styles.back}
              >
                <ArrowLeft size={20} color="#FFFFFF" />
              </Pressable>
            ) : null}
            <View style={styles.logoPill}>
              <FlpLogo height={26} />
            </View>
          </View>
          <Text style={styles.heroTitle}>{heroTitle}</Text>
          {heroSubtitle ? <Text style={styles.heroSubtitle}>{heroSubtitle}</Text> : null}
          {compact ? null : (
            <View style={styles.highlights}>
              {HIGHLIGHTS.map(({ icon: Icon, label }) => (
                <View key={label} style={styles.highlight}>
                  <Icon size={14} color={colors.brandGreen} />
                  <Text style={styles.highlightText}>{label}</Text>
                </View>
              ))}
            </View>
          )}
        </Gradient>

        <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {subtitle ? <View style={styles.subtitle}>{subtitle}</View> : null}
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function AuthNote({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' }) {
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[styles.note, tone === 'error' && styles.noteError]}
    >
      <Text style={[styles.noteText, tone === 'error' && styles.noteErrorText]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface },
  scroll: { flexGrow: 1, backgroundColor: colors.primary },
  hero: { paddingHorizontal: 24, paddingBottom: 52, overflow: 'hidden', gap: 8 },
  heroCompact: { paddingBottom: 44 },
  watermark: { position: 'absolute', right: -60, bottom: -50, opacity: 0.12 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  back: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoPill: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', lineHeight: 34, letterSpacing: -0.4, maxWidth: 320 },
  heroSubtitle: { color: colors.onPrimaryMuted, fontSize: 15, lineHeight: 21, maxWidth: 320 },
  highlights: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  highlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  highlightText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  sheet: {
    flexGrow: 1,
    marginTop: -28,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 28,
  },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, letterSpacing: -0.3 },
  subtitle: { marginTop: 6, marginBottom: 22 },
  note: { backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12, marginBottom: 16 },
  noteText: { fontSize: 13, color: colors.primaryDark, lineHeight: 19, fontWeight: '600' },
  noteError: { backgroundColor: colors.dangerSoft },
  noteErrorText: { color: colors.danger },
});
