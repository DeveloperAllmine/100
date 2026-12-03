import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { TmsProvider } from 'localizator-sdk/react-native';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { Palette } from '@/constants/theme';

import { getMyProfile } from '@/lib/api';
import { SessionContext, UsernameChosenContext, useSessionState } from '@/lib/auth';
import { reportOlmInstallOnce } from '@/lib/olm/install';
import { syncTranslations, tms } from '@/lib/tms';

SplashScreen.preventAutoHideAsync();

/** Uygulama yalnızca koyu: gezinme renkleri tasarım sisteminden. */
const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, primary: Palette.violet, background: Palette.bg, card: Palette.bg, text: Palette.ink, border: Palette.line },
};

export default function RootLayout() {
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
          <ThemeProvider value={theme}>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Protected guard={user !== null && !needsUsername}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="user/[id]" />
                <Stack.Screen name="challenge/[id]" />
                <Stack.Screen name="challenge/new" options={{ presentation: 'modal' }} />
                <Stack.Screen name="today" options={{ presentation: 'modal' }} />
                <Stack.Screen name="checkin/[id]" options={{ presentation: 'fullScreenModal' }} />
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
