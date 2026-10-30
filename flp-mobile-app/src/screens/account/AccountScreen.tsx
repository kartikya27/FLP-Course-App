import { BookOpen, LogOut, Receipt, UserPen } from 'lucide-react-native';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { formatPhone } from '../../lib/format';
import type { TabScreenProps } from '../../navigation/types';
import { useSession } from '../../state/session';
import { Avatar } from '../../ui/Avatar';
import { Card } from '../../ui/Card';
import { ListRow } from '../../ui/ListRow';
import { Screen } from '../../ui/Screen';
import { colors, typography } from '../../ui/theme';

export function AccountScreen({ navigation }: TabScreenProps<'Account'>) {
  const profile = useSession(s => s.profile);
  const signOut = useSession(s => s.signOut);

  const confirmLogOut = () =>
    Alert.alert('Log out?', "You'll need an OTP to log in again.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: signOut },
    ]);

  return (
    <Screen scroll background={colors.background}>
      <Text style={[typography.display, styles.heading]}>Account</Text>
      <Card style={styles.profile}>
        <Avatar name={profile?.fullName ?? null} size={64} />
        <View style={styles.profileText}>
          <Text style={styles.name}>{profile?.fullName}</Text>
          {profile?.phone ? <Text style={styles.detail}>{formatPhone(profile.phone)}</Text> : null}
          {profile?.email ? <Text style={styles.detail}>{profile.email}</Text> : null}
        </View>
      </Card>

      <Card style={styles.menu}>
        <ListRow icon={UserPen} title="Edit profile" subtitle="Name and email" onPress={() => navigation.navigate('EditProfile')} />
        <View style={styles.divider} />
        <ListRow icon={Receipt} title="Purchase history" subtitle="Orders and payments" onPress={() => navigation.navigate('Orders')} />
        <View style={styles.divider} />
        <ListRow icon={BookOpen} title="My courses" onPress={() => navigation.navigate('MyCourses')} />
      </Card>

      <Card style={styles.menu}>
        <ListRow icon={LogOut} title="Log out" tone="danger" onPress={confirmLogOut} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { marginBottom: 16 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16 },
  profileText: { flex: 1, gap: 2 },
  name: { fontSize: 19, fontWeight: '800', color: colors.text },
  detail: { fontSize: 14, color: colors.textSecondary },
  menu: { paddingHorizontal: 16, marginTop: 16 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 48 },
});
