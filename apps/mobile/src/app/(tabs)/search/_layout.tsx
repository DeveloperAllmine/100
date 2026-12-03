import { Stack } from 'expo-router';

import { Palette } from '@/constants/theme';

/** Arama kendi yığınında: iOS'un yerel arama çubuğu başlıkta durur. */
export default function SearchLayout() {
  return <Stack screenOptions={{ headerLargeTitle: true, headerTransparent: true, headerBlurEffect: 'systemChromeMaterialDark', headerLargeStyle: { backgroundColor: Palette.bg } }} />;
}
