import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { TmsProvider } from 'localizator-sdk/react-native';
import { useEffect } from 'react';
import { AppState, useColorScheme } from 'react-native';

import { SessionContext, useSessionState } from '@/lib/auth';
import { reportOlmInstallOnce } from '@/lib/olm/install';
import { syncTranslations, tms } from '@/lib/tms';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const user = useSessionState();

  useEffect(() => {
    syncTranslations();
    void reportOlmInstallOnce();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncTranslations();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (user !== undefined) SplashScreen.hide();
  }, [user]);

  if (user === undefined) return null;

  return (
    <TmsProvider client={tms}>
      <SessionContext value={user}>
        <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Protected guard={user !== null}>
              <Stack.Screen name="index" />
              <Stack.Screen name="feed" />
            </Stack.Protected>
            <Stack.Protected guard={user === null}>
              <Stack.Screen name="sign-in" />
            </Stack.Protected>
          </Stack>
        </ThemeProvider>
      </SessionContext>
    </TmsProvider>
  );
}
