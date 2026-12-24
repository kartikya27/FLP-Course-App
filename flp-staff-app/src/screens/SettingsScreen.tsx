import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { CalendarCheck, ChevronRight, MessageCircle, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import type { StackParamList } from '../navigation/types';
import { Card } from '../ui/Card';
import { Page } from '../ui/Page';
import { colors, radius, typography } from '../ui/theme';

export function SettingsScreen() {
  const navigation = useNavigation<NavigationProp<StackParamList>>();

  return (
    <Page>
      <Item
        icon={CalendarCheck}
        title="Staff attendance"
        text="Office location, Wi-Fi, working hours, holidays, reminders and salary"
        onPress={() => navigation.navigate('AttendanceSettings')}
      />
      <Item
        icon={MessageCircle}
        title="Email & WhatsApp"
        text="The accounts your messages are sent from"
        onPress={() => navigation.navigate('MessageSettings')}
      />
      <Text style={typography.caption}>Staff, roles, salaries and everything else are in the web panel.</Text>
    </Page>
  );
}

function Item({
  icon: Icon,
  title,
  text,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  onPress: () => void;
}) {
  return (
    <Card onPress={onPress} accessibilityLabel={title} style={styles.item}>
      <View style={styles.icon}>
        <Icon size={22} color={colors.primary} />
      </View>
      <View style={styles.fill}>
        <Text style={typography.heading}>{title}</Text>
        <Text style={styles.text}>{text}</Text>
      </View>
      <ChevronRight size={20} color={colors.muted} />
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  text: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 2 },
});
