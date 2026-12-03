import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';

import { UserProfile } from '@/components/user-profile';

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslationOTA();
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: '', headerShadowVisible: false, headerBackTitle: t('feed.back', {}, 'Back') }} />
      <UserProfile id={id} />
    </>
  );
}
