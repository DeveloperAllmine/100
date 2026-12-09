import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { StartScreen } from '@/components/start-screen';
import { ThemedText } from '@/components/themed-text';
import { display, Palette, Spacing } from '@/constants/theme';
import { getChallenge, uploadPhoto, type Challenge } from '@/lib/api';
import { pickPhoto, type PhotoSource } from '@/lib/photo';

/** Günün fotoğrafı: basılı tut, ateş ekranı kaplasın, fotoğrafı çek; sonra seri gri eski sayıdan renkli yenisine geçer. */
export default function CheckInScreen() {
  const { t } = useTranslationOTA();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [challenge, setChallenge] = useState<Challenge | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  /** Yüklemeden önceki ve sonraki seri */
  const [result, setResult] = useState<{ from: number; to: number } | null>(null);

  useEffect(() => {
    getChallenge(id).then(setChallenge, () => {
      Alert.alert(t('common.error'));
      router.back();
    });
  }, [id, t]);

  const upload = async (source: PhotoSource) => {
    if (!challenge?.progress) return;
    setBusy(true);
    try {
      const uri = await pickPhoto(source, t);
      if (!uri) return;
      const after = await uploadPhoto(id, uri);
      setResult({ from: challenge.progress.streak, to: after.progress?.streak ?? challenge.progress.streak });
    } catch (error) {
      console.warn('Photo upload failed', error);
      Alert.alert(t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  if (result) return <StreakCount {...result} onDone={() => router.back()} />;

  const progress = challenge?.progress;
  if (!progress) {
    return (
      <View style={[styles.fill, styles.center]}>
        <ActivityIndicator color={Palette.lavender} />
      </View>
    );
  }

  return (
    <StartScreen
      uploading={busy}
      onPick={(source) => void upload(source)}
      onBack={() => router.back()}
      streak={progress.streak}
      copy={{
        title: challenge.title,
        body: t('home.day', { day: progress.dayNumber, total: progress.totalDays }),
        hold: t('checkin.hold', {}, 'Hold to light it up'),
        pickTitle: t('checkin.pickTitle', {}, "Now show us today's photo"),
      }}
    />
  );
}

const SLIDE = 70;

/** Eski sayı gri olarak yukarı kayıp söner, yenisi renkli olarak alttan yaylanarak gelir. */
function StreakCount({ from, to, onDone }: { from: number; to: number; onDone: () => void }) {
  const { t } = useTranslationOTA();
  const step = useSharedValue(0);
  useEffect(() => {
    step.value = withDelay(500, withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) }));
  }, [step]);
  const scale = useSharedValue(0.6);
  useEffect(() => {
    scale.value = withDelay(650, withSpring(1, { damping: 9, stiffness: 140 }));
  }, [scale]);

  const old = useAnimatedStyle(() => ({ opacity: 1 - step.value, transform: [{ translateY: -SLIDE * step.value }] }));
  const next = useAnimatedStyle(() => ({ opacity: step.value, transform: [{ translateY: SLIDE * (1 - step.value) }, { scale: scale.value }] }));

  return (
    <SafeAreaView style={[styles.fill, styles.center]}>
      <View style={styles.stage} accessible accessibilityLabel={t('home.streak', { count: to })}>
        <Animated.Text style={[styles.number, styles.old, old]}>{from}</Animated.Text>
        <Animated.Text style={[styles.number, styles.new, next]}>{to}</Animated.Text>
      </View>
      <Animated.View entering={FadeIn.delay(900)} style={styles.after}>
        <View style={styles.label}>
          <SymbolView name="flame.fill" size={22} tintColor={Palette.lavender} />
          <ThemedText type="subtitle">{t('checkin.streak', {}, 'day streak')}</ThemedText>
        </View>
        <ThemedText themeColor="textSecondary" style={styles.centerText}>
          {t('home.streakScreen.body', {}, 'Come back tomorrow to keep it going.')}
        </ThemedText>
        <Button title={t('today.close', {}, 'Done')} onPress={onDone} />
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Palette.bg },
  center: { alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  stage: { height: 180, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  number: { position: 'absolute', fontWeight: 900, letterSpacing: -4, ...display(140) },
  old: { color: Palette.line },
  new: { color: Palette.lavender, textShadowColor: 'rgba(124, 77, 255, 0.8)', textShadowRadius: 30 },
  after: { alignSelf: 'stretch', alignItems: 'center', gap: Spacing.three },
  label: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  centerText: { textAlign: 'center' },
});
