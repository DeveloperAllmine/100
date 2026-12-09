import { Tabs } from 'expo-router/tabs';
import { useTranslationOTA } from 'localizator-sdk/react-native';

import { GlassTabBar } from '@/components/glass-tab-bar';
import { Palette } from '@/constants/theme';

export default function TabsLayout() {
  const { t } = useTranslationOTA();
  return (
    <Tabs tabBar={(props) => <GlassTabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: Palette.bg } }}>
      <Tabs.Screen name="index" options={{ title: t('tabs.home', {}, 'Home') }} />
      <Tabs.Screen name="search" options={{ title: t('discover.title', {}, 'Discover') }} />
      <Tabs.Screen name="today" options={{ title: t('today.title', {}, 'Today') }} />
      <Tabs.Screen name="new" options={{ title: t('challenge.create', {}, 'New challenge') }} />
      <Tabs.Screen name="profile" options={{ title: t('profile.open', {}, 'Profile') }} />
    </Tabs>
  );
}
