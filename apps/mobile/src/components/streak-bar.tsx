import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Palette, Radius, StreakGradient } from '@/constants/theme';

/** 100 günün ne kadarının geçtiği; ekrana girince 0'dan dolar. */
export function StreakBar({ day, total }: { day: number; total: number }) {
  const fill = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  const target = Math.min(1, day / total);

  useEffect(() => {
    fill.value = reduceMotion ? target : withTiming(target, { duration: 600, easing: Easing.out(Easing.cubic) });
  }, [target, reduceMotion, fill]);
  const style = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));

  return (
    <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: day }}>
      <Animated.View style={[styles.fill, style]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: Radius.pill, backgroundColor: Palette.line, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radius.pill, backgroundImage: StreakGradient('90deg') },
});
