import { isGlassEffectAPIAvailable, GlassView } from 'expo-glass-effect';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Palette, Radius, Spacing } from '@/constants/theme';

/** Dolgulu, yuvarlak hatlı ikonlar; seçili olan maviye döner. Etiket yok, sekmenin adı ekran okuyucuya gider. */
const ICONS: Record<string, SFSymbol> = {
  index: 'house.fill',
  discover: 'square.grid.2x2.fill',
  search: 'magnifyingglass',
  profile: 'person.fill',
};

const PAD = Spacing.two;
/** Merceğin kayışı ve oturuşu: az esneyen, sakin yaylar */
const SLIDE = { damping: 24, stiffness: 450, mass: 0.6 };
/** Basınca mercek yay gibi hızlanmayı beklemeden, ilk karede hareketlenir. */
const PRESS = { duration: 110, easing: Easing.out(Easing.cubic) };
/** Çubuğun ekranın solundan uzaklığı (styles.wrap.left); parmağın çubuktaki yerini bulmak için */
const BAR_LEFT = Spacing.three;
const SETTLE = { damping: 22, stiffness: 300 };
/** Cam merceğin hücresine göre iç boşluğu */
const LENS_INSET = 6;

/** Kapsülün yüksekliği; listeler altta bu kadar ve `space-six` pay bırakır. */
export const TAB_BAR_HEIGHT = 64;

/**
 * Ekranın altında yüzen cam navigasyon: Ana sayfa, Keşfet, ortada Başlat (+), Ara ve Profil.
 * iOS 26+'da gerçek Liquid Glass (GlassView); öncesinde ve Android'de yarı saydam koyu dolgu.
 * shortcut: eski iOS'ta arkası bulanıklaşmaz (expo-blur kurulu değil); gerekirse expo-blur BlurView ile değiştir.
 */
export function GlassTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const glass = isGlassEffectAPIAvailable();
  const Container = glass ? GlassView : View;
  const [width, setWidth] = useState(0);
  const cell = (width - PAD * 2) / state.routes.length;

  // Telegram'daki gibi: seçili sekmenin arkasındaki cam mercek kayar, kayarken yatayda esneyip yerine oturur.
  const x = useSharedValue(0);
  const stretch = useSharedValue(1);
  const target = state.index * cell;
  /** İlk ölçümde mercek animasyonsuz yerine konur. */
  const placed = useRef(false);
  useEffect(() => {
    if (!cell) return;
    if (!placed.current) {
      placed.current = true;
      x.set(target);
      return;
    }
    x.set(withSpring(target, SLIDE));
    stretch.set(withSequence(withTiming(1.15, { duration: 120 }), withSpring(1, SETTLE)));
  }, [cell, target, x, stretch]);

  // Çubukta parmak kaydırılınca mercek parmağı izler; bırakınca en yakın sekmeye (+ hariç) oturur.
  const last = state.routes.length - 1;
  /** Merceğin ortası parmağın tam altına gelir; çubuğun dışına taşmaz. */
  const under = useCallback((pageX: number) => Math.min(Math.max(pageX - BAR_LEFT - PAD - cell / 2, 0), last * cell), [cell, last]);
  const pan = useMemo(() => {
    return PanResponder.create({
      // Dokunuşlar düğmelerde kalır; ancak yatay kaydırma başlayınca çubuk devralır.
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: (_, g) => {
        x.set(withTiming(under(g.moveX), { duration: 90 }));
        stretch.set(withTiming(1.08, { duration: 120 }));
      },
      onPanResponderMove: (_, g) => x.set(under(g.moveX)),
      onPanResponderRelease: (_, g) => {
        let index = Math.min(Math.max(Math.round(x.get() / cell), 0), last);
        if (state.routes[index].name === 'start') index += g.dx > 0 ? 1 : -1;
        const route = state.routes[index];
        stretch.set(withSpring(1, SETTLE));
        if (index === state.index) {
          x.set(withSpring(target, SLIDE));
          return;
        }
        const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (event.defaultPrevented) x.set(withSpring(target, SLIDE));
        else navigateToTab(route.key);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderTerminate: () => {
        x.set(withSpring(target, SLIDE));
        stretch.set(withSpring(1, SETTLE));
      },
    });
  }, [cell, target, state.routes, state.index, emitter, navigateToTab, x, stretch, last, under]);
  const lens = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { scaleX: stretch.get() }, { scaleY: 1 - (stretch.get() - 1) * 0.3 }] }));

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom - Spacing.two, Spacing.three) }]}>
      <Container
        {...(glass ? { glassEffectStyle: 'regular' as const, colorScheme: 'dark' as const, isInteractive: true } : {})}
        style={[styles.bar, !glass && styles.fallback]}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        {...pan.panHandlers}
        accessibilityRole="tablist">
        {cell ? <Animated.View pointerEvents="none" style={[styles.lens, { width: cell - LENS_INSET * 2, left: PAD + LENS_INSET }, lens]} /> : null}
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const label = descriptors[route.key].options.title ?? route.name;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };

          if (route.name === 'start') {
            return (
              <Pressable
                key={route.key}
                accessibilityRole="button"
                accessibilityLabel={label}
                onPress={onPress}
                style={({ pressed }) => [styles.item, { transform: [{ scale: pressed ? 0.9 : 1 }] }]}>
                <View style={styles.start}>
                  <SymbolView name="plus" weight="bold" size={26} tintColor={Palette.onViolet} fallback={<Text style={styles.plus}>+</Text>} />
                </View>
              </Pressable>
            );
          }

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              onPress={onPress}
              // Mercek parmak kalkmayı beklemeden basılan noktaya ortalanır; bırakınca sekmenin ortasına oturur.
              onPressIn={(event) => x.set(withTiming(under(event.nativeEvent.pageX), PRESS))}
              onPressOut={() => x.set(withSpring(index * cell, SLIDE))}
              style={({ pressed }) => [styles.item, { transform: [{ scale: pressed ? 0.9 : 1 }] }]}>
              <TabIcon name={ICONS[route.name] ?? 'circle.fill'} focused={focused} />
            </Pressable>
          );
        })}
      </Container>
    </View>
  );
}

/** Seçilince ikon kısa bir zıplamayla maviye döner. */
function TabIcon({ name, focused }: { name: SFSymbol; focused: boolean }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (focused) scale.set(withSequence(withTiming(0.8, { duration: 90 }), withSpring(1, { damping: 8, stiffness: 300 })));
  }, [focused, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View style={pop}>
      <SymbolView name={name} weight="semibold" size={26} tintColor={focused ? Palette.sky : Palette.inkMuted} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: BAR_LEFT, right: Spacing.three },
  bar: {
    height: TAB_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: PAD,
    borderRadius: Radius.xl,
    overflow: 'hidden',
    boxShadow: '0 12px 40px rgba(0, 0, 0, 0.55)',
  },
  fallback: { backgroundColor: 'rgba(22, 22, 34, 0.92)', borderWidth: 1, borderColor: Palette.glassStroke },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', height: '100%' },
  lens: {
    position: 'absolute',
    top: LENS_INSET,
    bottom: LENS_INSET,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(61, 214, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    boxShadow: '0 0 18px rgba(61, 214, 255, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.25)',
  },
  start: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.violet,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 8px 28px rgba(124, 77, 255, 0.55)',
  },
  plus: { color: Palette.onViolet, fontSize: 28, fontWeight: 800 },
});
