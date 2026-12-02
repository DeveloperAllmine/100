import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { TmsProvider } from 'localizator-sdk/react-native';
import { useEffect, useState } from 'react';
import { AppState, useColorScheme } from 'react-native';

import { getMyProfile } from '@/lib/api';
import { SessionContext, UsernameChosenContext, useSessionState } from '@/lib/auth';
import { reportOlmInstallOnce } from '@/lib/olm/install';
import { syncTranslations, tms } from '@/lib/tms';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const user = useSessionState();
  /** Hangi kullanıcı için kullanıcı adı sorulacağı; başka kullanıcıya ait sonuç geçersiz sayılır. */
  const [check, setCheck] = useState<{ userId: string; needsUsername: boolean }>();
  const needsUsername = user && check?.userId === user.id ? check.needsUsername : undefined;

  useEffect(() => {
    syncTranslations();
    void reportOlmInstallOnce();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncTranslations();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!user) return;
    // shortcut: profil okunamazsa (ağ hatası) uygulama açılır, ad bir sonraki açılışta sorulur; ad seçmeyen kişi akışta görünmez.
    getMyProfile().then(
      (profile) => setCheck({ userId: user.id, needsUsername: profile === null }),
      () => setCheck({ userId: user.id, needsUsername: false }),
    );
  }, [user]);

  const ready = user === null || (user !== undefined && needsUsername !== undefined);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) return null;

  return (
    <TmsProvider client={tms}>
      <SessionContext value={user}>
        <UsernameChosenContext value={() => user && setCheck({ userId: user.id, needsUsername: false })}>
          <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Protected guard={user !== null && !needsUsername}>
                <Stack.Screen name="index" />
                <Stack.Screen name="feed" />
                <Stack.Screen name="search" />
                <Stack.Screen name="user/[id]" />
                <Stack.Screen name="challenge/[id]" />
                <Stack.Screen name="challenge/new" options={{ presentation: 'modal' }} />
              </Stack.Protected>
              <Stack.Protected guard={user !== null && !!needsUsername}>
                <Stack.Screen name="username" />
              </Stack.Protected>
              <Stack.Protected guard={user === null}>
                <Stack.Screen name="sign-in" />
              </Stack.Protected>
            </Stack>
          </ThemeProvider>
        </UsernameChosenContext>
      </SessionContext>
    </TmsProvider>
  );
}
