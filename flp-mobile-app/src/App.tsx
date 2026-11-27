import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AnimatedSplash } from './brand/AnimatedSplash';
import { RootNavigator } from './navigation/RootNavigator';
import type { AppStackParamList } from './navigation/types';
import { startSessionListener, useSession } from './state/session';
import { PushManager } from './ui/PushManager';
import { colors } from './ui/theme';

const queryClient = new QueryClient();
const navigationRef = createNavigationContainerRef<AppStackParamList>();

function App() {
  const sessionKnown = useSession(s => s.status !== 'loading');
  const [splashDone, setSplashDone] = useState(false);
  useEffect(() => startSessionListener(), []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <View style={styles.root}>
          <NavigationContainer ref={navigationRef}>
            <StatusBar barStyle="dark-content" />
            <RootNavigator />
          </NavigationContainer>
          <PushManager navigation={navigationRef} />
          {splashDone ? null : <AnimatedSplash ready={sessionKnown} onFinish={() => setSplashDone(true)} />}
        </View>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  // The window background carries the launch-screen logo; screens sit on this instead.
  root: { flex: 1, backgroundColor: colors.background },
});

export default App;
