import { isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Stack } from 'expo-router';

import { Palette } from '@/constants/theme';

/** Arama kendi yığınında: iOS'un yerel arama çubuğu başlıkta durur. */
export default function SearchLayout() {
  // iOS 26 kaydırma kenarını kendi bulanıklaştırır; üstüne blur koymak iki efekti üst üste bindirir (RNScreens uyarısı).
  const headerBlurEffect = isGlassEffectAPIAvailable() ? undefined : ('systemChromeMaterialDark' as const);
  return <Stack screenOptions={{ headerLargeTitle: true, headerTransparent: true, headerBlurEffect, headerLargeStyle: { backgroundColor: Palette.bg } }} />;
}
