import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Link } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getChallenge, uploadPhoto, type Challenge } from '@/lib/api';
import { auth } from '@/lib/auth';

const COLUMNS = 7;

const addDays = (day: string, count: number) => new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);

export default function HomeScreen() {
  const { t } = useTranslationOTA();
  const theme = useTheme();
  /** undefined = yükleniyor, null = challenge başlamadı */
  const [challenge, setChallenge] = useState<Challenge | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = () => getChallenge().then(setChallenge, () => setFailed(true));
  useEffect(() => {
    void load();
  }, []);
  const retry = () => {
    setFailed(false);
    void load();
  };

  const upload = async (source: 'camera' | 'library') => {
    if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
      Alert.alert(t('home.cameraDenied'));
      return;
    }
    // quality verildiği için seçici JPEG üretir (HEIC sunucuda kabul edilmez).
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8 };
    const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;

    setUploading(true);
    try {
      const starting = !challenge || challenge.finished;
      setChallenge(await uploadPhoto(asset.uri));
      if (starting) Alert.alert(t('home.started.title'), t('home.started.body'));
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

  const photoByDay = new Map(challenge?.photos.map((photo) => [photo.day, photo.url]));

  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.fill}>
        <ScrollView contentContainerStyle={styles.content}>
          {challenge ? (
            <>
              <View style={styles.header}>
                <ThemedText type="subtitle">
                  {challenge.finished ? t('home.finished.title') : t('home.day', { day: challenge.dayNumber, total: challenge.totalDays })}
                </ThemedText>
                <ThemedText themeColor="textSecondary">
                  🔥 {t('home.streak', { count: challenge.streak })} · {t('home.completed', { count: challenge.completed })}
                </ThemedText>
              </View>

              <Button
                title={t(challenge.finished ? 'home.finished.cta' : challenge.uploadedToday ? 'home.replace' : 'home.upload')}
                onPress={chooseSource}
                loading={uploading}
              />

              <View style={styles.grid}>
                {Array.from({ length: challenge.totalDays }, (_, index) => {
                  const day = addDays(challenge.startDate, index);
                  const url = photoByDay.get(day);
                  return (
                    <View key={day} style={styles.cell} accessible accessibilityLabel={`${day}${url ? ' ✓' : ''}`}>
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
                    </View>
                  );
                })}
              </View>
            </>
          ) : (
            <View style={styles.empty}>
              <ThemedText type="subtitle">{t('home.empty.title')}</ThemedText>
              <ThemedText themeColor="textSecondary">{t('home.empty.body')}</ThemedText>
              <Button title={t('home.empty.cta')} onPress={chooseSource} loading={uploading} />
            </View>
          )}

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
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  content: { padding: Spacing.three, gap: Spacing.four, flexGrow: 1 },
  header: { gap: Spacing.one },
  empty: { flex: 1, justifyContent: 'center', gap: Spacing.three },
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -Spacing.half },
  cell: { width: `${100 / COLUMNS}%`, aspectRatio: 1, padding: Spacing.half },
  cellInner: { flex: 1, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  cellNumberOnPhoto: { color: '#ffffff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },
  signOut: { alignSelf: 'center', padding: Spacing.two },
});
