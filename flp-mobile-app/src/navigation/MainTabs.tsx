import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { HomeScreen } from '../screens/home/HomeScreen';
import { MyLearningScreen } from '../screens/learning/MyLearningScreen';
import { LiveClassesScreen } from '../screens/live/LiveClassesScreen';
import { TeachingScreen } from '../screens/teaching/TeachingScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { useSession } from '../state/session';
import { colors } from '../ui/theme';

const Tab = createBottomTabNavigator();

export function MainTabs() {
  const isTeacher = useSession(s => s.profile?.role === 'teacher');

  return (
    <Tab.Navigator screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary }}>
      <Tab.Screen name="Home" component={HomeScreen} />
      {isTeacher && <Tab.Screen name="Teaching" component={TeachingScreen} />}
      <Tab.Screen name="MyLearning" component={MyLearningScreen} options={{ title: 'My Learning' }} />
      <Tab.Screen name="Live" component={LiveClassesScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}
