import { router } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { useTranslationOTA } from 'localizator-sdk/react-native';

import { GlassTabBar } from '@/components/glass-tab-bar';
import { Palette } from '@/constants/theme';

export default function TabsLayout() {
  const { t } = useTranslationOTA();
  return (
    <Tabs tabBar={(props) => <GlassTabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: Palette.bg } }}>
      <Tabs.Screen name="index" options={{ title: t('tabs.home', {}, 'Home') }} />
      <Tabs.Screen name="discover" options={{ title: t('discover.title', {}, 'Discover') }} />
      <Tabs.Screen
        name="start"
        options={{ title: t('challenge.create', {}, 'New challenge') }}
        // Başlat bir sekme değil: yeni challenge formunu modal açar.
        listeners={{
          tabPress: (event) => {
            event.preventDefault();
            router.push('/challenge/new');
          },
        }}
      />
      <Tabs.Screen name="search" options={{ title: t('search.title', {}, 'Search') }} />
      <Tabs.Screen name="profile" options={{ title: t('profile.open', {}, 'Profile') }} />
    </Tabs>
  );
}
