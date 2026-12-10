import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Sheet } from '@/components/sheet';
import { StartScreen } from '@/components/start-screen';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Accent, Palette, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { answerRequest, getChallenge, getRequests, joinChallenge, uploadPhoto, type Challenge, type JoinRequest } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { pickPhoto, type PhotoSource } from '@/lib/photo';

const addDays = (day: string, count: number) => new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);

export default function ChallengeScreen() {
  const { t } = useTranslationOTA();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  /** undefined = yükleniyor */
  const [challenge, setChallenge] = useState<Challenge | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const user = useUser();
  /** Kurucuya gösterilen, onay bekleyen katılma istekleri */
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const ownsPrivate = challenge !== undefined && challenge.visibility === 'private' && challenge.ownerId === user?.id;
  /** Tam ekran gösterilen fotoğrafın adresi */
  const [viewing, setViewing] = useState<string | null>(null);
  /** Seri uyarısının en son gösterildiği gün: aynı gün ikinci kez sorulmasın */
  const remindedFor = useRef<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const { height } = useWindowDimensions();
  /** Takvim açılışta bir kez bugünün satırına kaydırılır; sonra kullanıcının kaydırması bozulmaz. */
  const scrolledToToday = useRef(false);
  /** Yüklemeden sonra gösterilen tam sayfa ekran */
  const [celebration, setCelebration] = useState<'started' | 'streak' | null>(null);
  /** Açık alt kart: seri hatırlatması ya da fotoğraf kaynağı */
  const [sheet, setSheet] = useState<'reminder' | 'source' | null>(null);
  const progress = challenge?.progress;

  // Günün fotoğraf ekranından dönünce seri ve takvim güncel olsun.
  useFocusEffect(
    useCallback(() => {
      getChallenge(id).then(setChallenge, () => setFailed(true));
    }, [id]),
  );
  useEffect(() => {
    const load = () => getChallenge(id).then(setChallenge, () => setFailed(true));
    // Uygulama açıkken gün dönmüş olabilir: öne gelince sunucudaki "bugün" yeniden okunur.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    return () => subscription.remove();
  }, [id]);
  const retry = () => {
    setFailed(false);
    getChallenge(id).then(setChallenge, () => setFailed(true));
  };

  useEffect(() => {
    if (ownsPrivate) getRequests(id).then(setRequests, (error) => console.warn('Requests failed', error));
  }, [id, ownsPrivate]);

  const answer = async (request: JoinRequest, approve: boolean) => {
    try {
      await answerRequest(id, request.userId, approve);
      setRequests((current) => current.filter((item) => item.userId !== request.userId));
      if (approve) setChallenge(await getChallenge(id));
    } catch (error) {
      console.warn('Answering request failed', error);
      Alert.alert(t('common.error'));
    }
  };

  const join = async () => {
    setBusy(true);
    try {
      setChallenge(await joinChallenge(id));
    } catch (error) {
      console.warn('Join failed', error);
      Alert.alert(t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const upload = async (source: PhotoSource) => {
    if (!progress) return;
    setBusy(true);
    try {
      const uri = await pickPhoto(source, t);
      if (!uri) return;

      const starting = progress.completed === 0;
      const replacing = progress.uploadedToday;
      setChallenge(await uploadPhoto(id, uri));
      if (!replacing) setCelebration(starting ? 'started' : 'streak');
    } catch (error) {
      console.warn('Photo upload failed', error);
      Alert.alert(t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  /** Bugünün fotoğrafı yoksa basılı tutmalı fotoğraf ekranı; varsa değiştirmek için kaynak sorulur. */
  const addPhoto = () => {
    setSheet(null);
    if (progress?.uploadedToday) setSheet('source');
    else router.push({ pathname: '/checkin/[id]', params: { id } });
  };
  const pickFrom = (source: PhotoSource) => {
    setSheet(null);
    void upload(source);
  };

  useEffect(() => {
    if (!progress || progress.completed === 0 || progress.finished || progress.uploadedToday || remindedFor.current === progress.today) return;
    remindedFor.current = progress.today;
    setSheet('reminder');
  }, [progress]);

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

  const back = (
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
      <ThemedText type="link">{t('common.back', {}, 'Back')}</ThemedText>
    </Pressable>
  );

  const about = (
    <>
      <ThemedText type="subtitle">{challenge.title}</ThemedText>
      {challenge.description ? <ThemedText>{challenge.description}</ThemedText> : null}
      <ThemedText type="small" themeColor="textSecondary">
        {challenge.visibility === 'private' ? '🔒 ' : ''}
        {t(
          'challenge.meta',
          { owner: challenge.ownerName ?? '', count: challenge.memberCount },
          `by ${challenge.ownerName ?? ''} · ${challenge.memberCount} joined`,
        )}
      </ThemedText>
    </>
  );

  if (!progress) {
    return (
      <ThemedView style={styles.fill}>
        <SafeAreaView style={styles.fill}>
          <ScrollView contentContainerStyle={styles.content}>
            {back}
            {about}
            <ThemedText themeColor="textSecondary">
              {challenge.requested
                ? t('challenge.requestedHint', {}, 'Request sent. Your day 1 starts when the owner approves it.')
                : challenge.visibility === 'private'
                  ? t('challenge.privateHint', {}, 'The owner approves who joins. Your day 1 starts when you are in.')
                  : t('challenge.joinHint', {}, 'Your day 1 starts the day you join.')}
            </ThemedText>
            <Button
              variant="sky"
              title={
                challenge.requested
                  ? t('challenge.requested', {}, 'Requested')
                  : challenge.visibility === 'private'
                    ? t('challenge.request', {}, 'Request to join')
                    : t('challenge.join', {}, 'Join')
              }
              onPress={() => void join()}
              loading={busy}
              disabled={challenge.requested}
            />
          </ScrollView>
        </SafeAreaView>
      </ThemedView>
    );
  }

  const celebrationModal = (
    <Modal visible={celebration !== null} statusBarTranslucent animationType="fade" onRequestClose={() => setCelebration(null)}>
      <View style={[styles.fill, styles.center, { backgroundColor: Accent }]}>
        <ThemedText type="title" style={styles.onAccent}>
          {celebration === 'started' ? '🎉' : `🔥 ${progress.streak}`}
        </ThemedText>
        <ThemedText type="subtitle" style={styles.onAccent}>
          {celebration === 'started' ? t('home.started.title') : t('home.streakScreen.title', { count: progress.streak }, `${progress.streak} day streak!`)}
        </ThemedText>
        <ThemedText style={styles.onAccent}>
          {celebration === 'started' ? t('home.started.body') : t('home.streakScreen.body', {}, 'Come back tomorrow to keep it going.')}
        </ThemedText>
        <Button variant="glass" title={t('common.continue', {}, 'Continue')} onPress={() => setCelebration(null)} />
      </View>
    </Modal>
  );

  // Bekleyen istek varsa sahibi onları görebilsin diye başlangıç ekranı atlanır.
  if (progress.completed === 0 && !progress.finished && !requests.length) {
    return (
      <>
        <StartScreen uploading={busy} onPick={(source) => void upload(source)} onBack={() => router.back()} />
        {celebrationModal}
      </>
    );
  }

  const photoByDay = new Map(progress.photos.map((photo) => [photo.day, photo.url]));

  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.fill}>
        <ScrollView ref={scroll} contentContainerStyle={styles.content}>
          {back}
          <View style={styles.header}>
            <View style={styles.fill}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                {challenge.title}
              </ThemedText>
              <ThemedText type="subtitle">
                {progress.finished ? t('home.finished.title') : t('home.day', { day: progress.dayNumber, total: progress.totalDays })}
              </ThemedText>
              <ThemedText themeColor="textSecondary">{t('home.completed', { count: progress.completed })}</ThemedText>
            </View>
            <ThemedText type="title" accessibilityLabel={t('home.streak', { count: progress.streak })}>
              🔥 {progress.streak}
            </ThemedText>
          </View>

          {/* Bütün günler ekran genişliğinde, haftalık satırlar halinde aşağı doğru dizilir. */}
          <View
            style={styles.grid}
            onLayout={({ nativeEvent: { layout } }) => {
              if (scrolledToToday.current) return;
              scrolledToToday.current = true;
              // Bugünün satırı ekranın ortasına yakın gelir; zaten görünüyorsa sayfa en üstte kalır.
              const row = Math.floor((progress.dayNumber - 1) / 7);
              scroll.current?.scrollTo({ y: Math.max(0, layout.y + row * (layout.width / 7) - height * 0.4), animated: false });
            }}>
            {Array.from({ length: progress.totalDays }, (_, index) => {
              const day = addDays(progress.startDate, index);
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
                      { backgroundColor: theme.backgroundElement, opacity: day > progress.today ? 0.5 : 1 },
                      day === progress.today && { borderWidth: 2, borderColor: Palette.violet },
                    ]}>
                    {url ? <Image source={url} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
                    <ThemedText type="smallBold" style={url ? styles.cellNumberOnPhoto : undefined}>
                      {index + 1}
                    </ThemedText>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {requests.length ? (
            <View style={styles.about}>
              <ThemedText type="smallBold">{t('challenge.requests', { count: requests.length }, `Join requests (${requests.length})`)}</ThemedText>
              {requests.map((request) => (
                <View key={request.userId} style={styles.request}>
                  <ThemedText style={styles.fill}>{request.name ?? request.userId}</ThemedText>
                  <Pressable accessibilityRole="button" onPress={() => void answer(request, false)} style={styles.decline}>
                    <ThemedText type="link" themeColor="textSecondary">
                      {t('challenge.decline', {}, 'Decline')}
                    </ThemedText>
                  </Pressable>
                  <Button title={t('challenge.approve', {}, 'Approve')} onPress={() => void answer(request, true)} />
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.about}>{about}</View>
        </ScrollView>
        {progress.finished ? null : (
          <View style={styles.footer}>
            <Button title={progress.uploadedToday ? t('home.replace') : t('today.add', {}, 'Light it up')} onPress={addPhoto} loading={busy} />
          </View>
        )}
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
      <Sheet
        visible={sheet === 'reminder'}
        onClose={() => setSheet(null)}
        emoji="🔥"
        title={t('home.reminder.title', {}, "Don't lose your streak!")}
        body={t('home.reminder.body', { day: progress.dayNumber }, `Day ${progress.dayNumber} has started. Add today's photo to keep going.`)}>
        <Button title={t('today.add', {}, 'Light it up')} onPress={addPhoto} />
        <Button variant="ghost" title={t('home.reminder.later', {}, 'Later')} onPress={() => setSheet(null)} />
      </Sheet>
      <Sheet visible={sheet === 'source'} onClose={() => setSheet(null)} emoji="📸" title={t('home.source.title')}>
        <Button title={t('home.source.camera')} onPress={() => pickFrom('camera')} />
        <Button variant="ghost" title={t('home.source.library')} onPress={() => pickFrom('library')} />
      </Sheet>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  content: { padding: Spacing.three, gap: Spacing.four, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  about: { gap: Spacing.two },
  request: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  decline: { padding: Spacing.two },
  back: { alignSelf: 'flex-start', paddingVertical: Spacing.two },
  onAccent: { color: Palette.onViolet, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -Spacing.half },
  // 100/7 değil: tam bölüm bazı ekran genişliklerinde yuvarlamayla taşıp 7. hücreyi alt satıra atıyor.
  cell: { width: '14.28%', aspectRatio: 1, padding: Spacing.half },
  footer: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
  cellInner: { flex: 1, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  cellNumberOnPhoto: { color: '#ffffff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },
  viewer: { flex: 1, backgroundColor: '#000000' },
});
