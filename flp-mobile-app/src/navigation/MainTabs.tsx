import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { BookOpen, CircleUser, House, MessageCircleQuestion, Radio, type LucideIcon } from 'lucide-react-native';
import { AccountScreen } from '../screens/account/AccountScreen';
import { DoubtsHomeScreen } from '../screens/doubts/DoubtsHomeScreen';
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
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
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
        name="Doubts"
        component={DoubtsHomeScreen}
        options={{ tabBarIcon: icon(MessageCircleQuestion) }}
      />
      <Tab.Screen name="Account" component={AccountScreen} options={{ tabBarIcon: icon(CircleUser) }} />
    </Tab.Navigator>
  );
}
