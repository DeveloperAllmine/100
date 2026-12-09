import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, useAnimatedValue, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { display, Palette, Spacing } from '@/constants/theme';

import { Button } from './button';
import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

const HOLD_MS = 1400;
const FLAME = require('@/assets/images/splash-icon.png');
const TORCH = 84;
// Mavilik baştan büyük çizilip küçültülür; büyürken kenarı keskin kalır.
const FLOOD = 2000;
/** Kıvılcım taneleri: düğmenin kenarından dışarı; uzaklığı, boyu ve rengi değişen on altı tane */
const SPARKS = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * Math.PI) / 8 + 0.2;
  const reach = [110, 60, 150, 80][i % 4];
  const at = (r: number) => ({ x: Math.cos(angle) * r, y: Math.sin(angle) * r });
  return { from: at(TORCH / 2), to: at(TORCH / 2 + reach), size: [14, 8, 11, 7][i % 4], color: i % 2 ? Palette.lavender : Palette.ink };
});

type Copy = { title: string; body: string; hold: string; pickTitle: string };

/**
 * Fotoğraftan önceki ekran: alttaki alev düğmesine basınca etrafında kıvılcım çakar, basılı tuttukça mavilik düğmeden yayılıp ekranı kaplar,
 * sonra mor alev (ve verildiyse seri) belirir ve fotoğraf istenir. Metinler verilmezse challenge'ın ilk fotoğrafı içindir.
 */
export function StartScreen(props: {
  uploading: boolean;
  onPick: (source: 'camera' | 'library') => void;
  onBack: () => void;
  copy?: Partial<Copy>;
  streak?: number;
}) {
  const { t } = useTranslationOTA();
  const fill = useAnimatedValue(0);
  // 1 = kıvılcım sönmüş
  const spark = useAnimatedValue(1);
  const wiggle = useAnimatedValue(0);
  const beat = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [filled, setFilled] = useState(false);
  const copy: Copy = {
    title: t('home.start.title', {}, "Ready? Let's start"),
    body: t('home.start.body', {}, 'One photo a day, for 100 days.'),
    hold: t('home.start.hold', {}, 'Hold to start'),
    pickTitle: t('home.start.pickTitle', {}, 'Now take your first photo'),
    ...props.copy,
  };

  useEffect(() => () => clearTimeout(beat.current), []);

  // Düğme arada bir hafifçe sallanır: basılacak yer burası.
  useEffect(() => {
    const turn = (toValue: number) => Animated.timing(wiggle, { toValue, duration: 70, useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([Animated.delay(1400), turn(1), turn(-1), turn(1), turn(-1), turn(0)]));
    loop.start();
    return () => loop.stop();
  }, [wiggle]);

  const light = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setFilled(true);
  };

  const hold = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid);
    spark.setValue(0);
    Animated.timing(spark, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();

    // Titreşim: mavilik yayıldıkça vuruşlar sıklaşır ve sertleşir.
    const startedAt = Date.now();
    const pulse = () => {
      const p = Math.min(1, (Date.now() - startedAt) / HOLD_MS);
      const { Light, Medium, Heavy } = Haptics.ImpactFeedbackStyle;
      void Haptics.impactAsync(p < 0.35 ? Light : p < 0.7 ? Medium : Heavy);
      beat.current = setTimeout(pulse, 240 - 180 * p);
    };
    clearTimeout(beat.current);
    beat.current = setTimeout(pulse, 240);

    Animated.timing(fill, { toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => {
      clearTimeout(beat.current);
      if (finished) light();
    });
  };
  const release = () => {
    clearTimeout(beat.current);
    Animated.timing(fill, { toValue: 0, duration: 200, useNativeDriver: true }).start();
  };

  if (filled) {
    return (
      <Lit streak={props.streak} back={<Back onPress={props.onBack} disabled={props.uploading} />}>
        <ThemedText type="subtitle" style={styles.onDark}>
          {copy.pickTitle}
        </ThemedText>
        <Button title={t('home.source.camera')} onPress={() => props.onPick('camera')} loading={props.uploading} />
        <Pressable accessibilityRole="button" disabled={props.uploading} onPress={() => props.onPick('library')} style={styles.link}>
          <ThemedText style={styles.onDark}>{t('home.source.library')}</ThemedText>
        </Pressable>
      </Lit>
    );
  }

  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.screen}>
        <Back onPress={props.onBack} />
        <View style={styles.center}>
          <ThemedText type="subtitle">{copy.title}</ThemedText>
          <ThemedText themeColor="textSecondary">{copy.body}</ThemedText>
        </View>
        {/* Sonda durur ki yayılan mavilik başlığı ve geri tuşunu da örtsün. */}
        <View style={styles.torchSlot}>
          <Animated.View
            style={[styles.spread, { transform: [{ scale: fill.interpolate({ inputRange: [0, 0.6, 1], outputRange: [TORCH / FLOOD, 0.25, 1] }) }] }]}
          />
          {/* Şok halkası: düğmeden dışarı açılıp söner. */}
          <Animated.View
            style={[
              styles.ring,
              {
                opacity: spark.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.6, 0] }),
                transform: [{ scale: spark.interpolate({ inputRange: [0, 1], outputRange: [1, 3.2] }) }],
              },
            ]}
          />
          {SPARKS.map(({ from, to, size, color }, i) => (
            <Animated.View
              key={i}
              style={[
                styles.spark,
                { width: size, height: size, backgroundColor: color, boxShadow: `0 0 14px 2px ${color}` },
                {
                  opacity: spark.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
                  transform: [
                    { translateX: spark.interpolate({ inputRange: [0, 1], outputRange: [from.x, to.x] }) },
                    { translateY: spark.interpolate({ inputRange: [0, 1], outputRange: [from.y, to.y] }) },
                    { scale: spark.interpolate({ inputRange: [0, 1], outputRange: [1.2, 0.6] }) },
                  ],
                },
              ]}
            />
          ))}
          <Animated.View style={{ transform: [{ rotate: wiggle.interpolate({ inputRange: [-1, 1], outputRange: ['-7deg', '7deg'] }) }] }}>
            {/* Basılı tutamayan ekran okuyucu kullanıcıları için "activate" eylemi aynı işi yapar. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.hold}
              accessibilityActions={[{ name: 'activate' }]}
              onAccessibilityAction={light}
              onPressIn={hold}
              onPressOut={release}
              style={({ pressed }) => [styles.torch, { transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
              <Image source={FLAME} tintColor={Palette.onBright} style={styles.torchFlame} />
            </Pressable>
          </Animated.View>
        </View>
      </SafeAreaView>
      {/* Daire her ekran boyunda köşelere yetişmeyebilir; son anda düz mavi garantiler. */}
      <Animated.View style={[styles.overlay, styles.flood, { opacity: fill.interpolate({ inputRange: [0, 0.85, 1], outputRange: [0, 0, 1] }) }]} />
    </ThemedView>
  );
}

function Back(props: { onPress: () => void; disabled?: boolean }) {
  const { t } = useTranslationOTA();
  return (
    <Pressable accessibilityRole="button" hitSlop={12} disabled={props.disabled} onPress={props.onPress} style={styles.back}>
      <ThemedText type="link" themeColor="textSecondary">
        {t('common.back', {}, 'Back')}
      </ThemedText>
    </Pressable>
  );
}

/** Mavi çekilir, mor alev belirir, seri sayısı yukarıdan kayarak gelir; altında fotoğraf seçenekleri. */
function Lit({ streak, back, children }: { streak?: number; back: ReactNode; children: ReactNode }) {
  const { t } = useTranslationOTA();
  const reveal = useAnimatedValue(0);
  const drop = useAnimatedValue(0);
  useEffect(() => {
    Animated.timing(reveal, { toValue: 1, duration: 400, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    Animated.spring(drop, { toValue: 1, delay: 150, damping: 11, stiffness: 120, useNativeDriver: true }).start();
  }, [reveal, drop]);

  return (
    <View style={[styles.fill, styles.dark]}>
      <SafeAreaView style={styles.screen}>
        {back}
        <View style={styles.center}>
          <View style={styles.lit}>
            <Animated.View style={{ opacity: reveal, transform: [{ scale: drop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
              <Image source={FLAME} style={styles.litFlame} />
            </Animated.View>
            {streak !== undefined && (
              <Animated.Text
                accessibilityLabel={t('home.streak', { count: streak })}
                style={[
                  styles.streak,
                  {
                    opacity: drop.interpolate({ inputRange: [0, 0.3], outputRange: [0, 1], extrapolate: 'clamp' }),
                    transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-360, 0] }) }],
                  },
                ]}>
                {streak}
              </Animated.Text>
            )}
          </View>
          <Animated.View style={[styles.actions, { opacity: reveal }]}>{children}</Animated.View>
        </View>
      </SafeAreaView>
      <Animated.View style={[styles.overlay, styles.flood, { opacity: reveal.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dark: { backgroundColor: Palette.bg },
  screen: { flex: 1, padding: Spacing.four },
  back: { alignSelf: 'flex-start' },
  center: { flex: 1, justifyContent: 'center', gap: Spacing.three },
  overlay: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  flood: { backgroundColor: Palette.sky },
  torchSlot: { alignSelf: 'center', width: TORCH, height: TORCH, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.four },
  spread: { position: 'absolute', width: FLOOD, height: FLOOD, borderRadius: FLOOD / 2, backgroundColor: Palette.sky, pointerEvents: 'none' },
  torch: {
    width: TORCH,
    height: TORCH,
    borderRadius: TORCH / 2,
    backgroundColor: Palette.sky,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 8px 28px rgba(61, 214, 255, 0.45)',
  },
  torchFlame: { width: 44, height: 44 },
  ring: { position: 'absolute', width: TORCH, height: TORCH, borderRadius: TORCH / 2, borderWidth: 4, borderColor: Palette.ink, pointerEvents: 'none' },
  spark: { position: 'absolute', borderRadius: 7, pointerEvents: 'none' },
  lit: { alignItems: 'center', gap: Spacing.two },
  litFlame: { width: 120, height: 120 },
  streak: { color: Palette.lavender, fontWeight: 900, letterSpacing: -3, ...display(96) },
  actions: { gap: Spacing.three },
  onDark: { color: Palette.ink, textAlign: 'center' },
  link: { alignSelf: 'center', padding: Spacing.two },
});
