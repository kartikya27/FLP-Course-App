import { BookOpen, Globe, MessageCircleQuestion, Radio, Users, type LucideIcon } from 'lucide-react-native';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlpLogo } from '../../brand/FlpLogo';
import { useSupport } from '../../api/hooks';
import { APP_VERSION } from '../../config/app';
import type { AppScreenProps } from '../../navigation/types';
import { ListRow } from '../../ui/ListRow';
import { colors, radius, shadow } from '../../ui/theme';

const OFFERS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: BookOpen, title: 'Recorded courses', text: 'Learn at your own pace and pick up where you left off.' },
  { icon: Radio, title: 'Live classes', text: 'Learn live with FLP coaches and watch the recording later.' },
  { icon: Users, title: 'Small batches', text: 'Learn with a group and message your teacher directly.' },
  { icon: MessageCircleQuestion, title: 'Doubt support', text: 'Ask questions in every course and get answers.' },
];

export function AboutScreen(_props: AppScreenProps<'About'>) {
  const SUPPORT = useSupport();
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <View style={styles.brand}>
        <FlpLogo height={54} />
        <Text style={styles.tagline}>Learn a skill that pays.</Text>
        <Text style={styles.version}>Version {APP_VERSION}</Text>
      </View>

      <View style={styles.card}>
        {OFFERS.map(({ icon: Icon, title, text }) => (
          <View key={title} style={styles.offer}>
            <View style={styles.offerIcon}>
              <Icon size={18} color={colors.primary} />
            </View>
            <View style={styles.offerText}>
              <Text style={styles.offerTitle}>{title}</Text>
              <Text style={styles.offerBody}>{text}</Text>
            </View>
          </View>
        ))}
      </View>

      {SUPPORT.website ? (
        <View style={[styles.card, styles.links]}>
          <ListRow
            icon={Globe}
            title="Visit our website"
            subtitle={SUPPORT.website.replace(/^https?:\/\//, '')}
            onPress={() => Linking.openURL(SUPPORT.website).catch(() => undefined)}
          />
        </View>
      ) : null}

      <Text style={styles.footer}>© {new Date().getFullYear()} FLP Worldwide · Made in India</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 40 },
  brand: { alignItems: 'center', paddingVertical: 24, gap: 8 },
  tagline: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 8 },
  version: { fontSize: 13, color: colors.muted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 16,
    ...shadow.card,
  },
  offer: { flexDirection: 'row', gap: 12 },
  offerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offerText: { flex: 1 },
  offerTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  offerBody: { fontSize: 13, color: colors.textSecondary, marginTop: 2, lineHeight: 19 },
  links: { marginTop: 16, paddingVertical: 0, gap: 0 },
  footer: { textAlign: 'center', fontSize: 12, color: colors.muted, marginTop: 24 },
});
