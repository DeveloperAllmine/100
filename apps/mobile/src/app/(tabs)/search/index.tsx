import { router, Stack } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { DiscoverList } from '@/components/discover-list';
import { TAB_BAR_HEIGHT } from '@/components/glass-tab-bar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { search, setFollowing, type UserResult } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { storage } from '@/lib/storage';
import type { SearchBarCommands } from 'react-native-screens';

type Results = Awaited<ReturnType<typeof search>>;

/** Yazmayı bitirmesi beklenir; her harfte istek gitmez. */
const DEBOUNCE_MS = 250;
const RECENT_MAX = 10;

/** Son aramalar cihazda, kişiye göre ayrı tutulur. */
function readRecent(key: string): string[] {
  try {
    const list: unknown = JSON.parse(storage.getString(key) ?? '[]');
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export default function SearchScreen() {
  const { t } = useTranslationOTA();
  const theme = useTheme();
  const [query, setQuery] = useState('');
  /** Sonuçlar, ait oldukları aramayla; undefined = henüz sonuç yok */
  const [results, setResults] = useState<{ query: string; data: Results } | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const trimmed = query.trim();
  const searchBar = useRef<SearchBarCommands>(null);
  const recentKey = `recentSearches:${useUser()?.id ?? ''}`;
  const [recent, setRecent] = useState(() => readRecent(recentKey));
  const saveRecent = (list: string[]) => {
    setRecent(list);
    storage.set(recentKey, JSON.stringify(list));
  };
  /** Aranan metin; aynısı varsa başa taşınır. */
  const remember = () => {
    if (trimmed) saveRecent([trimmed, ...recent.filter((item) => item.toLocaleLowerCase() !== trimmed.toLocaleLowerCase())].slice(0, RECENT_MAX));
  };
  const pickRecent = (item: string) => {
    searchBar.current?.setText(item);
    setQuery(item);
  };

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
          title: t('discover.title', {}, 'Discover'),
          headerSearchBarOptions: {
            placeholder: t('search.placeholder', {}, 'People and challenges'),
            autoCapitalize: 'none',
            hideWhenScrolling: false,
            // iOS 26 aramayı alt araç çubuğuna koyar; orası kendi alt menümüzün arkasında kalır.
            placement: 'stacked',
            ref: searchBar,
            onChangeText: (event) => setQuery(event.nativeEvent.text),
            onSearchButtonPress: remember,
          },
        }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag">
        {!trimmed && recent.length ? (
          <>
            <View style={styles.recentHead}>
              <ThemedText type="smallBold">{t('search.recent', {}, 'Recent')}</ThemedText>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => saveRecent([])}>
                <ThemedText type="small" themeColor="textSecondary">
                  {t('search.clearRecent', {}, 'Clear all')}
                </ThemedText>
              </Pressable>
            </View>
            {recent.map((item) => (
              <View key={item} style={styles.recent}>
                <Pressable accessibilityRole="button" onPress={() => pickRecent(item)} style={[styles.fill, styles.person]}>
                  <SymbolView name="clock.arrow.circlepath" size={18} tintColor={Palette.inkMuted} />
                  <ThemedText numberOfLines={1} style={styles.fill}>
                    {item}
                  </ThemedText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('search.removeRecent', { query: item }, `Remove ${item}`)}
                  onPress={() => saveRecent(recent.filter((each) => each !== item))}
                  style={styles.remove}>
                  <SymbolView name="xmark" size={14} tintColor={Palette.inkMuted} />
                </Pressable>
              </View>
            ))}
          </>
        ) : null}
        {!trimmed ? <DiscoverList /> : null}
        {failed ? <ThemedText themeColor="textSecondary">{t('common.error')}</ThemedText> : null}
        {loading && !data ? <ActivityIndicator /> : null}
        {data && !data.users.length && !data.challenges.length && !loading ? (
          <ThemedText themeColor="textSecondary">{t('search.none', { query: trimmed }, `Nothing found for "${trimmed}".`)}</ThemedText>
        ) : null}

        {data?.users.length ? <ThemedText type="smallBold">{t('search.people', {}, 'People')}</ThemedText> : null}
        {data?.users.map((user) => (
          <View key={user.userId} style={row}>
            <Pressable
              accessibilityRole="link"
              onPress={() => {
                remember();
                router.push({ pathname: '/user/[id]', params: { id: user.userId } });
              }}
              style={[styles.fill, styles.person]}>
              <Avatar name={user.name} url={user.avatarUrl} size={40} />
              <ThemedText style={styles.nick}>@{user.name}</ThemedText>
            </Pressable>
            <Button
              compact
              variant={user.following ? 'ghost' : 'primary'}
              title={user.following ? t('feed.unfollow', {}, 'Following') : t('feed.follow', {}, 'Follow')}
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
            onPress={() => {
              remember();
              router.push({ pathname: '/challenge/[id]', params: { id: challenge.id } });
            }}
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
  content: { padding: Spacing.three, paddingBottom: TAB_BAR_HEIGHT + Spacing.six, gap: Spacing.three, flexGrow: 1 },
  person: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  nick: { fontWeight: 600 },
  recentHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recent: { flexDirection: 'row', alignItems: 'stretch', gap: Spacing.three },
  remove: { padding: Spacing.three, marginRight: -Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.lg, borderWidth: 1, borderColor: Palette.line },
});
