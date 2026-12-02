import { Link, router, useFocusEffect } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { listChallenges } from '@/lib/api';
import { auth, useUser } from '@/lib/auth';

type Lists = Awaited<ReturnType<typeof listChallenges>>;

export default function HomeScreen() {
  const { t } = useTranslationOTA();
  const theme = useTheme();
  const user = useUser();
  /** undefined = yükleniyor */
  const [lists, setLists] = useState<Lists | undefined>(undefined);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    listChallenges().then(setLists, () => setFailed(true));
  }, []);
  // Detaydan dönünce (fotoğraf, katılma) liste güncel olsun.
  useFocusEffect(load);

  if (lists === undefined) {
    return (
      <ThemedView style={[styles.fill, styles.center]}>
        {failed ? (
          <>
            <ThemedText>{t('common.error')}</ThemedText>
            <Button title={t('common.retry')} onPress={load} />
          </>
        ) : (
          <ActivityIndicator />
        )}
      </ThemedView>
    );
  }

  const row = { backgroundColor: theme.backgroundElement };

  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.fill}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">{t('challenge.mine', {}, 'Your challenges')}</ThemedText>
          {lists.mine.length === 0 ? (
            <ThemedText themeColor="textSecondary">{t('challenge.none', {}, 'Create a challenge or join one below.')}</ThemedText>
          ) : null}
          {lists.mine.map((challenge) => (
            <Pressable
              key={challenge.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/challenge/[id]', params: { id: challenge.id } })}
              style={[styles.row, row]}>
              <View style={styles.fill}>
                <ThemedText type="smallBold">{challenge.title}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {challenge.progress.finished
                    ? t('home.finished.title')
                    : t('home.day', { day: challenge.progress.dayNumber, total: challenge.progress.totalDays })}
                </ThemedText>
              </View>
              <ThemedText accessibilityLabel={t('home.streak', { count: challenge.progress.streak })}>
                {challenge.progress.uploadedToday ? '✓ ' : ''}🔥 {challenge.progress.streak}
              </ThemedText>
            </Pressable>
          ))}

          <Button title={t('challenge.create', {}, 'New challenge')} onPress={() => router.push('/challenge/new')} />

          {lists.discover.length ? (
            <>
              <ThemedText type="subtitle">{t('challenge.discover', {}, 'Join a challenge')}</ThemedText>
              {lists.discover.map((challenge) => (
                <Pressable
                  key={challenge.id}
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/challenge/[id]', params: { id: challenge.id } })}
                  style={[styles.row, row]}>
                  <View style={styles.fill}>
                    <ThemedText type="smallBold">{challenge.title}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {challenge.visibility === 'private' ? '🔒 ' : ''}
                      {t(
                        'challenge.meta',
                        { owner: challenge.ownerName ?? '', count: challenge.memberCount },
                        `by ${challenge.ownerName ?? ''} · ${challenge.memberCount} joined`,
                      )}
                    </ThemedText>
                  </View>
                  {challenge.requested ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      {t('challenge.requested', {}, 'Requested')}
                    </ThemedText>
                  ) : null}
                </Pressable>
              ))}
            </>
          ) : null}

          <Link href="/feed" style={styles.link}>
            <ThemedText type="link">{t('feed.open', {}, 'Feed')}</ThemedText>
          </Link>
          <Link href="/search" style={styles.link}>
            <ThemedText type="link">{t('search.open', {}, 'Search')}</ThemedText>
          </Link>
          {user ? (
            <Link href={{ pathname: '/user/[id]', params: { id: user.id } }} style={styles.link}>
              <ThemedText type="link">{t('profile.open', {}, 'Profile')}</ThemedText>
            </Link>
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => void auth.logout()} style={styles.link}>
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
  content: { padding: Spacing.three, gap: Spacing.three, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: 16 },
  link: { alignSelf: 'center', padding: Spacing.two },
});
