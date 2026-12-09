import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useState } from 'react';
import { Animated, Pressable, StyleSheet, useAnimatedValue, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Accent, Palette, Spacing } from '@/constants/theme';

import { Button } from './button';
import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

const HOLD_MS = 1200;

type Copy = { title: string; body: string; hold: string; pickTitle: string };

/** Fotoğraftan önceki ekran: düğme basılı tutulunca sayfa renkle dolar, sonra fotoğraf istenir. Metinler verilmezse challenge'ın ilk fotoğrafı içindir. */
export function StartScreen(props: { uploading: boolean; onPick: (source: 'camera' | 'library') => void; onBack: () => void; copy?: Partial<Copy> }) {
  const { t } = useTranslationOTA();
  const fill = useAnimatedValue(0);
  const [filled, setFilled] = useState(false);
  const copy: Copy = {
    title: t('home.start.title', {}, "Ready? Let's start"),
    body: t('home.start.body', {}, 'One photo a day, for 100 days.'),
    hold: t('home.start.hold', {}, 'Hold to start'),
    pickTitle: t('home.start.pickTitle', {}, 'Now take your first photo'),
    ...props.copy,
  };

  const hold = () =>
    Animated.timing(fill, { toValue: 1, duration: HOLD_MS, useNativeDriver: false }).start(({ finished }) => {
      if (finished) setFilled(true);
    });
  const release = () => Animated.timing(fill, { toValue: 0, duration: 200, useNativeDriver: false }).start();

  if (filled) {
    return (
      <View style={[styles.fill, { backgroundColor: Accent }]}>
        <SafeAreaView style={styles.content}>
          <ThemedText type="subtitle" style={styles.onAccent}>
            {copy.pickTitle}
          </ThemedText>
          <Button variant="glass" title={t('home.source.camera')} onPress={() => props.onPick('camera')} loading={props.uploading} />
          <Pressable accessibilityRole="button" disabled={props.uploading} onPress={() => props.onPick('library')} style={styles.link}>
            <ThemedText style={styles.onAccent}>{t('home.source.library')}</ThemedText>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={props.uploading} onPress={props.onBack} style={styles.link}>
            <ThemedText type="link" style={styles.onAccent}>
              {t('common.back', {}, 'Back')}
            </ThemedText>
          </Pressable>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <ThemedView style={styles.fill}>
      <Animated.View style={[styles.rising, { backgroundColor: Accent, height: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
      <SafeAreaView style={styles.content}>
        <ThemedText type="subtitle">{copy.title}</ThemedText>
        <ThemedText themeColor="textSecondary">{copy.body}</ThemedText>
        {/* Basılı tutamayan ekran okuyucu kullanıcıları için "activate" eylemi aynı işi yapar. */}
        <Button
          variant="sky"
          title={copy.hold}
          onPressIn={hold}
          onPressOut={release}
          accessibilityActions={[{ name: 'activate' }]}
          onAccessibilityAction={() => setFilled(true)}
        />
        <Pressable accessibilityRole="button" onPress={props.onBack} style={styles.link}>
          <ThemedText type="link" themeColor="textSecondary">
            {t('common.back', {}, 'Back')}
          </ThemedText>
        </Pressable>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  rising: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  content: { flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  onAccent: { color: Palette.onViolet, textAlign: 'center' },
  link: { alignSelf: 'center', padding: Spacing.two },
});
