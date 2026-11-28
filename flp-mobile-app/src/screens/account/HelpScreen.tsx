import {
  ChevronDown,
  ChevronRight,
  Globe,
  Mail,
  MessageCircle,
  MessageCircleQuestion,
  MessagesSquare,
  Phone,
} from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSupport } from '../../api/hooks';
import { formatPhone } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { ListRow } from '../../ui/ListRow';
import { colors, radius, shadow } from '../../ui/theme';

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'How do I join a live class?',
    a: 'Open the class from the Live tab or from your batch. The Join button appears 10 minutes before the class starts and opens the class in Zoom.',
  },
  {
    q: 'Where can I watch a class again?',
    a: 'After a class ends, open it from Live → Past or from your batch. Its recording appears on the class page once it is ready.',
  },
  {
    q: "I paid, but I can't see my course",
    a: 'Confirming a payment can take a minute. Pull down to refresh My Courses. If it still is not there, check Purchase history and contact us with the order number shown there.',
  },
  {
    q: 'Who can see my questions?',
    a: 'Doubts you ask in a course Q&A are visible to everyone in that course. Messages you send in your batch chat go only to your teacher.',
  },
  {
    q: 'How long can I watch a course?',
    a: 'Each course shows its access period on its page, and My Courses shows the date your access ends, if it does.',
  },
  {
    q: 'Is my payment safe?',
    a: 'Payments are handled by Razorpay. FLP never sees your card number or UPI PIN.',
  },
  {
    q: 'How do I change my name or email?',
    a: 'Go to Account → Edit profile. Your mobile number is how you log in, so it cannot be changed in the app.',
  },
];

function Faq({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.faq}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={q}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(o => !o)}
        style={styles.faqHeader}
      >
        <Text style={styles.faqQ}>{q}</Text>
        {open ? <ChevronDown size={18} color={colors.primary} /> : <ChevronRight size={18} color={colors.muted} />}
      </Pressable>
      {open ? <Text style={styles.faqA}>{a}</Text> : null}
    </View>
  );
}

const open = (url: string) => Linking.openURL(url).catch(() => undefined);
const digits = (phone: string) => phone.replace(/\D/g, '');

export function HelpScreen({ navigation }: AppScreenProps<'Help'>) {
  const SUPPORT = useSupport();
  const contacts = [
    SUPPORT.whatsapp
      ? {
          key: 'wa',
          icon: MessageCircle,
          title: 'Chat on WhatsApp',
          subtitle: formatPhone(SUPPORT.whatsapp),
          url: `https://wa.me/${digits(SUPPORT.whatsapp)}`,
        }
      : null,
    SUPPORT.phone
      ? { key: 'tel', icon: Phone, title: 'Call us', subtitle: formatPhone(SUPPORT.phone), url: `tel:${SUPPORT.phone}` }
      : null,
    SUPPORT.email
      ? { key: 'mail', icon: Mail, title: 'Email us', subtitle: SUPPORT.email, url: `mailto:${SUPPORT.email}` }
      : null,
    SUPPORT.website
      ? {
          key: 'web',
          icon: Globe,
          title: 'Visit our website',
          subtitle: SUPPORT.website.replace(/^https?:\/\//, ''),
          url: SUPPORT.website,
        }
      : null,
  ].filter(c => c !== null);

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <Text style={styles.lead}>We're here to help you keep learning.</Text>

      <Text style={styles.groupTitle}>Ask the people who teach you</Text>
      <View style={styles.card}>
        <ListRow
          icon={MessagesSquare}
          title="Message your teacher"
          subtitle="Private chat in your batch"
          iconColor={colors.success}
          iconBackground={colors.brandGreenSoft}
          onPress={() => navigation.navigate('Tabs', { screen: 'Batches' })}
        />
        <View style={styles.divider} />
        <ListRow
          icon={MessageCircleQuestion}
          title="Ask in Course Q&A"
          subtitle="Questions about a lesson"
          onPress={() => navigation.navigate('DoubtsHome')}
        />
      </View>

      {contacts.length ? (
        <>
          <Text style={styles.groupTitle}>Contact FLP support</Text>
          <View style={styles.card}>
            {contacts.map((c, i) => (
              <View key={c.key}>
                {i ? <View style={styles.divider} /> : null}
                <ListRow icon={c.icon} title={c.title} subtitle={c.subtitle} onPress={() => open(c.url)} />
              </View>
            ))}
          </View>
          {SUPPORT.hours ? <Text style={styles.hours}>Support hours: {SUPPORT.hours}</Text> : null}
        </>
      ) : null}

      <Text style={styles.groupTitle}>Frequently asked questions</Text>
      <View style={styles.card}>
        {FAQS.map((f, i) => (
          <View key={f.q}>
            {i ? <View style={styles.faqDivider} /> : null}
            <Faq q={f.q} a={f.a} />
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 40 },
  lead: { fontSize: 16, color: colors.textSecondary, lineHeight: 22 },
  groupTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.muted,
    letterSpacing: 0.8,
    marginTop: 22,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    ...shadow.card,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 50 },
  faqDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  faq: { paddingVertical: 4 },
  faqHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  faqQ: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  faqA: { fontSize: 14, color: colors.textSecondary, lineHeight: 21, paddingBottom: 12 },
  hours: { fontSize: 13, color: colors.muted, marginTop: 8 },
});
