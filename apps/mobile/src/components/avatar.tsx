import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { Fonts, Palette, StreakGradient } from '@/constants/theme';

/**
 * Streak halkalı profil fotoğrafı. Fotoğraf yoksa adın baş harfi.
 * `breathing`: günün fotoğrafı henüz yüklenmedi, halka yavaşça nefes alır.
 */
export function Avatar({ name, url, size, breathing }: { name: string; url?: string | null; size: number; breathing?: boolean }) {
  const ring = Math.max(2, Math.round(size / 32));
  const opacity = useSharedValue(1);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (breathing && !reduceMotion) opacity.value = withRepeat(withTiming(0.6, { duration: 1600 }), -1, true);
    else {
      cancelAnimation(opacity);
      opacity.value = 1;
    }
  }, [breathing, reduceMotion, opacity]);
  const ringStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  const inner = size - ring * 2;
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundImage: StreakGradient('135deg') }, ringStyle]} />
      <View
        style={[
          styles.inner,
          { margin: ring, width: inner, height: inner, borderRadius: inner / 2, borderWidth: Math.max(2, ring) },
        ]}>
        {url ? (
          <Image source={url} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
        ) : (
          <Text style={[styles.initial, { fontSize: inner * 0.42 }]}>{name.slice(0, 1).toUpperCase()}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  inner: { backgroundColor: Palette.surfaceRaised, borderColor: Palette.bg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  initial: { color: Palette.ink, fontWeight: 900, fontFamily: Fonts.rounded },
});
