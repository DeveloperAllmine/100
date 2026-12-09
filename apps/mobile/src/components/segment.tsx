import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { Palette, Radius, text } from '@/constants/theme';

/** İki seçenekli hap sekme; seçili gösterge kısa ve sakin kayar (yay sekmesi yok). */
export function Segment<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: [T, string][] }) {
  const [width, setWidth] = useState(0);
  const index = options.findIndex(([key]) => key === value);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming(index * width, { duration: 220, easing: Easing.out(Easing.cubic) }) }] }), [index, width]);

  return (
    <View style={styles.segment} accessibilityRole="tablist" onLayout={(event) => setWidth((event.nativeEvent.layout.width - 8) / options.length)}>
      {width ? <Animated.View style={[styles.thumb, { width }, thumb]} /> : null}
      {options.map(([key, label]) => (
        <Pressable
          key={key}
          accessibilityRole="tab"
          accessibilityState={{ selected: key === value }}
          onPress={() => onChange(key)}
          style={styles.segmentItem}>
          <Text style={[styles.segmentLabel, key === value && { color: Palette.onBright }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  segment: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: Radius.pill,
    backgroundColor: Palette.glassHighlight,
    borderWidth: 1,
    borderColor: Palette.glassStroke,
  },
  thumb: { position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: Radius.pill, backgroundColor: Palette.ink },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 9 },
  segmentLabel: { color: Palette.inkMuted, fontWeight: 600, ...text(15) },
});
