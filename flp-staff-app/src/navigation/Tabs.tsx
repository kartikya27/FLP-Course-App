import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { CalendarCheck, CircleUser, Settings, UsersRound, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMe } from '../api/hooks';
import type { Me } from '../api/types';
import { canAccess } from '../lib/access';
import { CheckInsScreen } from '../screens/CheckInsScreen';
import { MyAttendanceScreen } from '../screens/MyAttendanceScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { Notice } from '../ui/Notice';
import { colors } from '../ui/theme';
import type { StackParamList, TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();

const icon =
  (Icon: LucideIcon) =>
  ({ color, size }: { color: string; size: number }) =>
    <Icon color={color} size={size - 2} />;

// The navigator calls this as a function, so the hooks have to be in a component of their own.
const withBanner = ({ children }: { children: ReactNode }) => <Banner>{children}</Banner>;

export function Tabs({ me }: { me: Me }) {
  const insets = useSafeAreaInsets();
  const checks = canAccess(me.access, 'staff-check-ins', true);
  const settings = canAccess(me.access, 'attendance-settings', true);
  // Staff always see it: it tells them when marking is not switched on.
  const attendance = me.marks_attendance || !checks;

  return (
    <Tab.Navigator
      screenOptions={{
        headerTitleStyle: { fontWeight: '800', color: colors.text },
        headerShadowVisible: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '700' },
        // Room for the labels also with larger system text; below it are the phone's own buttons.
        tabBarStyle: { borderTopColor: colors.border, height: 62 + insets.bottom, paddingTop: 4 },
        tabBarHideOnKeyboard: true,
      }}
      screenLayout={withBanner}
    >
      {checks ? (
        <Tab.Screen
          name="CheckIns"
          component={CheckInsScreen}
          options={{ title: 'Staff check-ins', tabBarLabel: 'Check-ins', tabBarIcon: icon(UsersRound) }}
        />
      ) : null}
      {attendance ? (
        <Tab.Screen
          name="Attendance"
          component={MyAttendanceScreen}
          options={{ title: 'My attendance', tabBarLabel: 'Attendance', tabBarIcon: icon(CalendarCheck) }}
        />
      ) : null}
      {settings ? (
        <Tab.Screen name="Settings" component={SettingsScreen} options={{ tabBarIcon: icon(Settings) }} />
      ) : null}
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ title: 'My profile', tabBarLabel: 'Profile', tabBarIcon: icon(CircleUser) }}
      />
    </Tab.Navigator>
  );
}

/** Above every tab until the first password has been changed */
function Banner({ children }: { children: ReactNode }) {
  const navigation = useNavigation<NavigationProp<StackParamList>>();
  const { data: me } = useMe();

  return (
    <View style={styles.fill}>
      {me?.must_change_password ? (
        <View style={styles.banner}>
          <Notice
            kind="warning"
            text="You are still using the password that was created for you."
            action={{ title: 'Choose your own password', open: () => navigation.navigate('ChangePassword') }}
          />
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  banner: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.background },
});
