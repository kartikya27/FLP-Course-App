import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { BlockedScreen } from '../screens/BlockedScreen';
import { UnavailableScreen } from '../screens/UnavailableScreen';
import { UpdateRequiredScreen } from '../screens/UpdateRequiredScreen';
import { useAppConfig } from '../api/hooks';
import { APP_VERSION } from '../config/app';
import { isOlderVersion } from '../lib/version';
import { AboutScreen } from '../screens/account/AboutScreen';
import { EditProfileScreen } from '../screens/account/EditProfileScreen';
import { HelpScreen } from '../screens/account/HelpScreen';
import { OrdersScreen } from '../screens/account/OrdersScreen';
import { OtpScreen } from '../screens/auth/OtpScreen';
import { PhoneScreen } from '../screens/auth/PhoneScreen';
import { ProfileSetupScreen } from '../screens/auth/ProfileSetupScreen';
import { CheckoutScreen } from '../screens/checkout/CheckoutScreen';
import { PaymentSuccessScreen } from '../screens/checkout/PaymentSuccessScreen';
import { CourseDetailScreen } from '../screens/courses/CourseDetailScreen';
import { CoursesScreen } from '../screens/courses/CoursesScreen';
import { AskDoubtScreen } from '../screens/doubts/AskDoubtScreen';
import { CourseDoubtsScreen } from '../screens/doubts/CourseDoubtsScreen';
import { DoubtScreen } from '../screens/doubts/DoubtScreen';
import { DoubtsHomeScreen } from '../screens/doubts/DoubtsHomeScreen';
import { BatchScreen } from '../screens/batches/BatchScreen';
import { RecordingScreen } from '../screens/live/RecordingScreen';
import { CoursePlayerScreen } from '../screens/learning/CoursePlayerScreen';
import { LessonScreen } from '../screens/learning/LessonScreen';
import { LiveClassScreen } from '../screens/live/LiveClassScreen';
import { PdfReaderScreen } from '../screens/learning/PdfReaderScreen';
import { QuizScreen } from '../screens/learning/QuizScreen';
import { NotificationsScreen } from '../screens/notifications/NotificationsScreen';
import { useSession } from '../state/session';
import { colors } from '../ui/theme';
import { MainTabs } from './MainTabs';
import type { AppStackParamList, AuthStackParamList } from './types';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();

function AppNavigator() {
  return (
    <AppStack.Navigator
      screenOptions={{
        headerShadowVisible: false,
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        headerBackButtonDisplayMode: 'minimal',
        headerStyle: { backgroundColor: colors.surface },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <AppStack.Screen name="Tabs" component={MainTabs} options={{ headerShown: false }} />
      <AppStack.Screen name="Courses" component={CoursesScreen} options={{ title: 'All courses' }} />
      <AppStack.Screen name="CourseDetail" component={CourseDetailScreen} options={{ title: '' }} />
      <AppStack.Screen name="Checkout" component={CheckoutScreen} options={{ title: 'Checkout' }} />
      <AppStack.Screen
        name="PaymentSuccess"
        component={PaymentSuccessScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <AppStack.Screen name="CoursePlayer" component={CoursePlayerScreen} options={{ title: '' }} />
      <AppStack.Screen name="Lesson" component={LessonScreen} options={{ title: '' }} />
      <AppStack.Screen name="LiveClass" component={LiveClassScreen} options={{ title: 'Live class' }} />
      <AppStack.Screen name="Recording" component={RecordingScreen} options={{ title: 'Class recording' }} />
      <AppStack.Screen name="Batch" component={BatchScreen} options={{ title: 'Batch' }} />
      <AppStack.Screen name="Notifications" component={NotificationsScreen} options={{ title: 'Notifications' }} />
      <AppStack.Screen name="PdfReader" component={PdfReaderScreen} options={{ title: '' }} />
      <AppStack.Screen name="Quiz" component={QuizScreen} options={{ title: 'Chapter quiz' }} />
      <AppStack.Screen name="DoubtsHome" component={DoubtsHomeScreen} options={{ title: 'Course Q&A' }} />
      <AppStack.Screen name="CourseDoubts" component={CourseDoubtsScreen} options={{ title: 'Course Q&A' }} />
      <AppStack.Screen name="Doubt" component={DoubtScreen} options={{ title: 'Doubt' }} />
      <AppStack.Screen
        name="AskDoubt"
        component={AskDoubtScreen}
        options={{ title: 'Ask a doubt', presentation: 'modal' }}
      />
      <AppStack.Screen name="EditProfile" component={EditProfileScreen} options={{ title: 'Edit profile' }} />
      <AppStack.Screen name="Orders" component={OrdersScreen} options={{ title: 'Purchase history' }} />
      <AppStack.Screen name="Help" component={HelpScreen} options={{ title: 'Help & support' }} />
      <AppStack.Screen name="About" component={AboutScreen} options={{ title: 'About' }} />
    </AppStack.Navigator>
  );
}

export function RootNavigator() {
  const status = useSession(s => s.status);
  const config = useAppConfig().data;

  if (config?.minAppVersion && isOlderVersion(APP_VERSION, config.minAppVersion)) {
    return <UpdateRequiredScreen updateUrl={config.updateUrl} />;
  }

  switch (status) {
    case 'loading':
      return (
        <View style={styles.center}>
          <ActivityIndicator accessibilityLabel="Loading" color={colors.primary} />
        </View>
      );
    case 'signedOut':
      return (
        <AuthStack.Navigator screenOptions={{ headerShown: false }}>
          <AuthStack.Screen name="Phone" component={PhoneScreen} />
          <AuthStack.Screen name="Otp" component={OtpScreen} />
        </AuthStack.Navigator>
      );
    case 'needsProfile':
      return <ProfileSetupScreen />;
    case 'blocked':
      return <BlockedScreen />;
    case 'unavailable':
      return <UnavailableScreen />;
    case 'ready':
      return <AppNavigator />;
  }
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
