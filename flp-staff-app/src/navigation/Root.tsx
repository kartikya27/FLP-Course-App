import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StyleSheet, View } from 'react-native';
import { errorText, logOut } from '../api/client';
import { useMe } from '../api/hooks';
import { AttendanceSettingsScreen } from '../screens/AttendanceSettingsScreen';
import { ChangePasswordScreen } from '../screens/ChangePasswordScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { MessageSettingsScreen } from '../screens/MessageSettingsScreen';
import { useSession } from '../state/session';
import { Button } from '../ui/Button';
import { ErrorView, LoadingView } from '../ui/StateViews';
import { colors } from '../ui/theme';
import { Tabs } from './Tabs';
import type { StackParamList } from './types';

const Stack = createNativeStackNavigator<StackParamList>();

export function Root() {
  const status = useSession(s => s.status);

  if (status === 'loading') return <LoadingView />;
  return status === 'in' ? <LoggedIn /> : <LoginScreen />;
}

function LoggedIn() {
  const { data: me, error, refetch } = useMe();

  if (!me || !me.institute) {
    if (!me && !error) return <LoadingView />;
    return (
      <View style={styles.page}>
        <ErrorView
          message={me ? 'This app is for schools and coachings. The super admin uses the web panel.' : errorText(error)}
          onRetry={me ? undefined : refetch}
        />
        <Button title="Log out" variant="ghost" onPress={logOut} style={styles.logOut} />
      </View>
    );
  }

  return (
    <Stack.Navigator
      screenOptions={{
        headerTitleStyle: { fontWeight: '800', color: colors.text },
        headerTintColor: colors.primary,
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="Tabs" options={{ headerShown: false }}>
        {() => <Tabs me={me} />}
      </Stack.Screen>
      <Stack.Screen
        name="AttendanceSettings"
        component={AttendanceSettingsScreen}
        options={{ title: 'Staff attendance' }}
      />
      <Stack.Screen name="MessageSettings" component={MessageSettingsScreen} options={{ title: 'Email & WhatsApp' }} />
      <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} options={{ title: 'Change password' }} />
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  logOut: { marginBottom: 48, marginHorizontal: 32 },
});
