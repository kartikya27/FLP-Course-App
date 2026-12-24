import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { BookOpen, CircleUser, House, MessagesSquare, Radio, type LucideIcon } from 'lucide-react-native';
import { useMyBatches } from '../api/hooks';
import { AccountScreen } from '../screens/account/AccountScreen';
import { BatchesScreen } from '../screens/batches/BatchesScreen';
import { HomeScreen } from '../screens/home/HomeScreen';
import { MyCoursesScreen } from '../screens/learning/MyCoursesScreen';
import { LiveClassesScreen } from '../screens/live/LiveClassesScreen';
import { colors } from '../ui/theme';
import type { TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();

const icon =
  (Icon: LucideIcon) =>
  ({ color, size }: { color: string; size: number }) => <Icon color={color} size={size - 2} />;

export function MainTabs() {
  // New messages from a teacher show as a badge on the Batches tab.
  const batches = useMyBatches();
  const unread = (batches.data ?? []).reduce((sum, b) => sum + b.unreadCount, 0);

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
        // No fixed height: the tab bar adds the home-indicator inset itself.
        tabBarStyle: { borderTopColor: colors.border, paddingTop: 6 },
        tabBarBadgeStyle: { backgroundColor: colors.live, fontSize: 10, fontWeight: '800' },
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ tabBarIcon: icon(House) }} />
      <Tab.Screen
        name="MyCourses"
        component={MyCoursesScreen}
        options={{ title: 'My Courses', tabBarIcon: icon(BookOpen) }}
      />
      <Tab.Screen name="Live" component={LiveClassesScreen} options={{ tabBarIcon: icon(Radio) }} />
      <Tab.Screen
        name="Batches"
        component={BatchesScreen}
        options={{ tabBarIcon: icon(MessagesSquare), tabBarBadge: unread ? (unread > 9 ? '9+' : unread) : undefined }}
      />
      <Tab.Screen name="Account" component={AccountScreen} options={{ tabBarIcon: icon(CircleUser) }} />
    </Tab.Navigator>
  );
}
