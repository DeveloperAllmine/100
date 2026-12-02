import { router, Stack } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { search, setFollowing, type UserResult } from '@/lib/api';

type Results = Awaited<ReturnType<typeof search>>;

/** Yazmayı bitirmesi beklenir; her harfte istek gitmez. */
const DEBOUNCE_MS = 250;

export default function SearchScreen() {
  const { t } = useTranslationOTA();
  const theme = useTheme();
  const [query, setQuery] = useState('');
  /** Sonuçlar, ait oldukları aramayla; undefined = henüz sonuç yok */
  const [results, setResults] = useState<{ query: string; data: Results } | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const trimmed = query.trim();

  useEffect(() => {
    if (!trimmed) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      search(trimmed, controller.signal).then(
        (data) => {
          setFailed(false);
          setResults({ query: trimmed, data });
        },
        () => {
          if (!controller.signal.aborted) setFailed(true);
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);

  const toggleFollow = async (user: UserResult) => {
    setPending(user.userId);
    try {
      await setFollowing(user.userId, !user.following);
      setResults(
        (current) =>
          current && {
            ...current,
            data: { ...current.data, users: current.data.users.map((item) => (item.userId === user.userId ? { ...item, following: !user.following } : item)) },
          },
      );
    } catch {
      Alert.alert(t('common.error'));
    } finally {
      setPending(null);
    }
  };

  const row = [styles.row, { backgroundColor: theme.backgroundElement }];
  const data = trimmed ? results?.data : undefined;
  const loading = trimmed !== '' && results?.query !== trimmed && !failed;

  return (
    <ThemedView style={styles.fill}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: t('search.title', {}, 'Search'),
          headerBackTitle: t('feed.back', {}, 'Back'),
          headerSearchBarOptions: {
            placeholder: t('search.placeholder', {}, 'People and challenges'),
            autoCapitalize: 'none',
            autoFocus: true,
            hideWhenScrolling: false,
            onChangeText: (event) => setQuery(event.nativeEvent.text),
          },
        }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag">
        {failed ? <ThemedText themeColor="textSecondary">{t('common.error')}</ThemedText> : null}
        {loading && !data ? <ActivityIndicator /> : null}
        {data && !data.users.length && !data.challenges.length && !loading ? (
          <ThemedText themeColor="textSecondary">{t('search.none', { query: trimmed }, `Nothing found for "${trimmed}".`)}</ThemedText>
        ) : null}

        {data?.users.length ? <ThemedText type="smallBold">{t('search.people', {}, 'People')}</ThemedText> : null}
        {data?.users.map((user) => (
          <View key={user.userId} style={row}>
            <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/user/[id]', params: { id: user.userId } })} style={styles.fill}>
              <ThemedText>{user.name}</ThemedText>
            </Pressable>
            <Button
              title={user.following ? t('feed.unfollow', {}, 'Unfollow') : t('feed.follow', {}, 'Follow')}
              loading={pending === user.userId}
              onPress={() => void toggleFollow(user)}
            />
          </View>
        ))}

        {data?.challenges.length ? <ThemedText type="smallBold">{t('search.challenges', {}, 'Challenges')}</ThemedText> : null}
        {data?.challenges.map((challenge) => (
          <Pressable
            key={challenge.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/challenge/[id]', params: { id: challenge.id } })}
            style={row}>
            <View style={styles.fill}>
              <ThemedText type="smallBold">{challenge.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {t(
                  'challenge.meta',
                  { owner: challenge.ownerName ?? '', count: challenge.memberCount },
                  `by ${challenge.ownerName ?? ''} · ${challenge.memberCount} joined`,
                )}
              </ThemedText>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.three, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: 16 },
});
