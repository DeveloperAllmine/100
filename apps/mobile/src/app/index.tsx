import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Link } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { StartScreen } from '@/components/start-screen';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Accent, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getChallenge, uploadPhoto, type Challenge } from '@/lib/api';
import { auth } from '@/lib/auth';

const CELL = 64;

const addDays = (day: string, count: number) => new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);

export default function HomeScreen() {
  const { t } = useTranslationOTA();
  const theme = useTheme();
  /** undefined = yükleniyor, null = challenge başlamadı */
  const [challenge, setChallenge] = useState<Challenge | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [uploading, setUploading] = useState(false);
  /** Tam ekran gösterilen fotoğrafın adresi */
  const [viewing, setViewing] = useState<string | null>(null);
  /** Seri uyarısının en son gösterildiği gün: aynı gün ikinci kez sorulmasın */
  const remindedFor = useRef<string | null>(null);
  /** Yüklemeden sonra gösterilen tam sayfa ekran */
  const [celebration, setCelebration] = useState<'started' | 'streak' | null>(null);

  const load = () => getChallenge().then(setChallenge, () => setFailed(true));
  useEffect(() => {
    void load();
    // Uygulama açıkken gün dönmüş olabilir: öne gelince sunucudaki "bugün" yeniden okunur.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    return () => subscription.remove();
  }, []);
  const retry = () => {
    setFailed(false);
    void load();
  };

  const upload = async (source: 'camera' | 'library') => {
    setUploading(true);
    try {
      if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        Alert.alert(t('home.cameraDenied'));
        return;
      }
      // Sunucu HEIC kabul etmez; "Compatible" iOS seçicisine fotoğrafı JPEG'e çevirtir.
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        quality: 0.8,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      const asset = result.assets?.[0];
      if (result.canceled || !asset) return;

      const starting = !challenge || challenge.finished;
      const replacing = !starting && challenge.uploadedToday;
      setChallenge(await uploadPhoto(asset.uri));
      if (!replacing) setCelebration(starting ? 'started' : 'streak');
    } catch (error) {
      console.warn('Photo upload failed', error);
      Alert.alert(t('common.error'));
    } finally {
      setUploading(false);
    }
  };

  const chooseSource = () =>
    Alert.alert(t('home.source.title'), undefined, [
      { text: t('home.source.camera'), onPress: () => void upload('camera') },
      { text: t('home.source.library'), onPress: () => void upload('library') },
      { text: t('common.cancel'), style: 'cancel' },
    ]);

  useEffect(() => {
    if (!challenge || challenge.finished || challenge.uploadedToday || remindedFor.current === challenge.today) return;
    remindedFor.current = challenge.today;
    Alert.alert(
      t('home.reminder.title', {}, "Don't lose your streak!"),
      t('home.reminder.body', { day: challenge.dayNumber }, `Day ${challenge.dayNumber} has started. Add today's photo to keep going.`),
      [
        { text: t('home.reminder.later', {}, 'Later'), style: 'cancel' },
        { text: t('home.upload'), onPress: chooseSource },
      ],
    );
  });

  if (challenge === undefined) {
    return (
      <ThemedView style={[styles.fill, styles.center]}>
        {failed ? (
          <>
            <ThemedText>{t('common.error')}</ThemedText>
            <Button title={t('common.retry')} onPress={retry} />
          </>
        ) : (
          <ActivityIndicator />
        )}
      </ThemedView>
    );
  }

  const celebrationModal = (
    <Modal visible={celebration !== null} statusBarTranslucent animationType="fade" onRequestClose={() => setCelebration(null)}>
      <View style={[styles.fill, styles.center, { backgroundColor: Accent }]}>
        <ThemedText type="title" style={styles.onAccent}>
          {celebration === 'started' ? '🎉' : `🔥 ${challenge?.streak ?? ''}`}
        </ThemedText>
        <ThemedText type="subtitle" style={styles.onAccent}>
          {celebration === 'started'
            ? t('home.started.title')
            : t('home.streakScreen.title', { count: challenge?.streak ?? 0 }, `${challenge?.streak ?? 0} day streak!`)}
        </ThemedText>
        <ThemedText style={styles.onAccent}>
          {celebration === 'started' ? t('home.started.body') : t('home.streakScreen.body', {}, 'Come back tomorrow to keep it going.')}
        </ThemedText>
        <Button title={t('common.continue', {}, 'Continue')} onPress={() => setCelebration(null)} />
      </View>
    </Modal>
  );

  if (!challenge) {
    return <StartScreen uploading={uploading} onPick={(source) => void upload(source)} onSignOut={() => void auth.logout()} />;
  }

  const photoByDay = new Map(challenge.photos.map((photo) => [photo.day, photo.url]));

  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.fill}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <View style={styles.fill}>
              <ThemedText type="subtitle">
                {challenge.finished ? t('home.finished.title') : t('home.day', { day: challenge.dayNumber, total: challenge.totalDays })}
              </ThemedText>
              <ThemedText themeColor="textSecondary">{t('home.completed', { count: challenge.completed })}</ThemedText>
            </View>
            <ThemedText type="title" accessibilityLabel={t('home.streak', { count: challenge.streak })}>
              🔥 {challenge.streak}
            </ThemedText>
          </View>

          {/* Şerit bugüne kaydırılmış açılır; bugünden önce iki gün görünür kalır. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentOffset={{ x: Math.max(0, challenge.dayNumber - 3) * CELL, y: 0 }}>
            {Array.from({ length: challenge.totalDays }, (_, index) => {
              const day = addDays(challenge.startDate, index);
              const url = photoByDay.get(day);
              return (
                <Pressable
                  key={day}
                  style={styles.cell}
                  disabled={!url}
                  onPress={() => setViewing(url ?? null)}
                  accessibilityRole={url ? 'imagebutton' : undefined}
                  accessibilityLabel={`${day}${url ? ' ✓' : ''}`}>
                  <View
                    style={[
                      styles.cellInner,
                      { backgroundColor: theme.backgroundElement, opacity: day > challenge.today ? 0.5 : 1 },
                      day === challenge.today && { borderWidth: 2, borderColor: theme.text },
                    ]}>
                    {url ? <Image source={url} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
                    <ThemedText type="smallBold" style={url ? styles.cellNumberOnPhoto : undefined}>
                      {index + 1}
                    </ThemedText>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          <Button
            title={t(challenge.finished ? 'home.finished.cta' : challenge.uploadedToday ? 'home.replace' : 'home.upload')}
            onPress={chooseSource}
            loading={uploading}
          />

          <Link href="/feed" style={styles.signOut}>
            <ThemedText type="link">{t('feed.open', {}, 'Feed')}</ThemedText>
          </Link>

          <Pressable accessibilityRole="button" onPress={() => void auth.logout()} style={styles.signOut}>
            <ThemedText type="link" themeColor="textSecondary">
              {t('home.signOut')}
            </ThemedText>
          </Pressable>
        </ScrollView>
      </SafeAreaView>

      <Modal visible={viewing !== null} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable
          style={styles.viewer}
          onPress={() => setViewing(null)}
          accessibilityRole="button"
          accessibilityLabel={t('home.closePhoto', {}, 'Close photo')}>
          <Image source={viewing} style={StyleSheet.absoluteFill} contentFit="contain" />
        </Pressable>
      </Modal>
      {celebrationModal}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  content: { padding: Spacing.three, gap: Spacing.four, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  onAccent: { color: '#ffffff', textAlign: 'center' },
  cell: { width: CELL, height: CELL, padding: Spacing.half },
  cellInner: { flex: 1, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  cellNumberOnPhoto: { color: '#ffffff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },
  viewer: { flex: 1, backgroundColor: '#000000' },
  signOut: { alignSelf: 'center', padding: Spacing.two },
});
