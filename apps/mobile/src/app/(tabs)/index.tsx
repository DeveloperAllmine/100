import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { TAB_BAR_HEIGHT } from '@/components/glass-tab-bar';
import { StreakPost } from '@/components/streak-post';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';
import { dueToday, getFeed, joinChallenge, listChallenges, setFire, setFollowing, type FeedPost, type FeedTab } from '@/lib/api';

type Mine = Awaited<ReturnType<typeof listChallenges>>['mine'];

/** Bugünün ekranı uygulama her açıldığında bir kez, eksik fotoğraf varsa ilk gelir. */
let launchChecked = false;

export default function HomeScreen() {
  const { t } = useTranslationOTA();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<FeedTab>('following');
  const [headerHeight, setHeaderHeight] = useState(0);
  const [mine, setMine] = useState<Mine>([]);

  const reload = useCallback(
    () =>
      listChallenges().then(
        (lists) => {
          setMine(lists.mine);
          if (launchChecked) return;
          launchChecked = true;
          if (dueToday(lists.mine).length) router.push('/today');
        },
        () => {},
      ),
    [],
  );
  // Challenge ekranından dönünce (fotoğraf, katılma) bugünkü durum güncel olsun.
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const best = Math.max(0, ...mine.map((challenge) => challenge.progress.streak));
  const due = dueToday(mine);

  /** Tek eksik: doğrudan o challenge'ın fotoğraf ekranı. Birden çok: bugünün ekranı. */
  const addToday = () => (due.length > 1 ? router.push('/today') : router.push({ pathname: '/checkin/[id]', params: { id: due[0].id } }));
  const glass = isGlassEffectAPIAvailable();
  const Bar = glass ? GlassView : View;

  return (
    <View style={styles.fill}>
      {(['following', 'foryou'] as const).map((key) => (
        // İki akış da açık kalır: sekme değişince kaydırma yeri kaybolmaz.
        <View key={key} style={[styles.fill, key !== tab && styles.hidden]}>
          <FeedList
            tab={key}
            active={key === tab}
            top={headerHeight}
            onEmptyAction={key === 'following' ? () => setTab('foryou') : undefined}
          />
        </View>
      ))}

      <Bar
        {...(glass ? { glassEffectStyle: 'regular' as const, colorScheme: 'dark' as const } : {})}
        style={[styles.header, { paddingTop: insets.top + Spacing.two }, !glass && styles.headerFallback]}
        onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
        <View style={styles.top}>
          <Text style={styles.brand} accessibilityRole="header">
            100
          </Text>
          {best ? (
            <View style={styles.best} accessible accessibilityLabel={t('home.streak', { count: best })}>
              <SymbolView name="flame.fill" size={16} tintColor={Palette.lavender} />
              <Text style={styles.bestCount}>{best}</Text>
            </View>
          ) : null}
        </View>
        {due.length ? (
          <Button
            compact
            onPress={addToday}
            title={
              due.length > 1
                ? t('today.left', { count: due.length }, `${due.length} challenges left today`)
                : t('today.addFor', { title: due[0].title }, `Light it up · ${due[0].title}`)
            }
          />
        ) : null}
        <Segment
          value={tab}
          onChange={setTab}
          options={[
            ['following', t('home.tabs.following', {}, 'Following')],
            ['foryou', t('home.tabs.forYou', {}, 'For you')],
          ]}
        />
      </Bar>
    </View>
  );
}

/** İki seçenekli hap sekme; seçili gösterge kısa ve sakin kayar (yay sekmesi yok). */
function Segment<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: [T, string][] }) {
  const [width, setWidth] = useState(0);
  const index = options.findIndex(([key]) => key === value);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming(index * width, { duration: 220, easing: Easing.out(Easing.cubic) }) }] }), [index, width]);

  return (
    <View style={styles.segment} accessibilityRole="tablist" onLayout={(event) => setWidth((event.nativeEvent.layout.width - 8) / options.length)}>
      {width ? <Animated.View style={[styles.thumb, { width }, thumb]} /> : null}
      {options.map(([key, label]) => (
        <Pressable
          key={key}
          accessibilityRole="tab"
          accessibilityState={{ selected: key === value }}
          onPress={() => onChange(key)}
          style={styles.segmentItem}>
          <Text style={[styles.segmentLabel, key === value && { color: Palette.onBright }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Bir sekmenin sonsuz akışı. */
function FeedList({ tab, top, active, onEmptyAction }: { tab: FeedTab; top: number; active: boolean; onEmptyAction?: () => void }) {
  const { t } = useTranslationOTA();
  /** undefined = ilk sayfa yükleniyor */
  const [posts, setPosts] = useState<FeedPost[] | undefined>(undefined);
  /** Sonraki sayfanın imleci; null = son sayfa */
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  /** İsteği süren gönderinin kişisi ya da challenge'ı */
  const [pending, setPending] = useState<string | null>(null);

  const load = useCallback(
    () =>
      getFeed(tab).then(
        (page) => {
          setFailed(false);
          setPosts(page.posts);
          setNext(page.next);
        },
        () => setFailed(true),
      ),
    [tab],
  );
  // Takip edilenler başka yerde (For you, profil, arama) değişebilir: o akış sekme açılınca ve ekrana dönünce yeniden yüklenir.
  const following = tab === 'following';
  useEffect(() => {
    if (!following) void load();
  }, [following, load]);
  useFocusEffect(
    useCallback(() => {
      if (following && active) void load();
    }, [following, active, load]),
  );

  const loadMore = async () => {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await getFeed(tab, next);
      setPosts((current) => [...(current ?? []), ...page.posts]);
      setNext(page.next);
    } catch {
      // Liste yerinde kalır; sona yeniden kaydırınca tekrar denenir.
    } finally {
      setLoadingMore(false);
    }
  };

  const toggleFollow = useCallback(
    async (post: FeedPost) => {
      setPending(post.id);
      try {
        await setFollowing(post.userId, !post.following);
        // Aynı kişinin bütün gönderileri birlikte güncellenir.
        setPosts((current) => current?.map((item) => (item.userId === post.userId ? { ...item, following: !post.following } : item)));
      } catch {
        Alert.alert(t('common.error'));
      } finally {
        setPending(null);
      }
    },
    [t],
  );

  // Alev hemen görünür; istek başarısız olursa geri alınır.
  const toggleFire = useCallback(async (post: FeedPost) => {
    const fired = !post.fired;
    const patch = (fields: Pick<FeedPost, 'fired' | 'fireCount'>) =>
      setPosts((current) => current?.map((item) => (item.id === post.id ? { ...item, ...fields } : item)));
    patch({ fired, fireCount: post.fireCount + (fired ? 1 : -1) });
    try {
      patch(await setFire(post.id, fired));
    } catch {
      patch({ fired: post.fired, fireCount: post.fireCount });
    }
  }, []);

  const join = useCallback(
    async (post: FeedPost) => {
      setPending(post.id);
      try {
        const challenge = await joinChallenge(post.challengeId);
        if (challenge.progress) setPosts((current) => current?.map((item) => (item.challengeId === post.challengeId ? { ...item, joined: true } : item)));
        router.push({ pathname: '/challenge/[id]', params: { id: post.challengeId } });
      } catch {
        Alert.alert(t('common.error'));
      } finally {
        setPending(null);
      }
    },
    [t],
  );

  if (posts === undefined) {
    return (
      <View style={[styles.fill, styles.center]}>
        {failed ? (
          <>
            <ThemedText>{t('common.error')}</ThemedText>
            <Button
              title={t('common.retry')}
              onPress={() => {
                setFailed(false);
                void load();
              }}
            />
          </>
        ) : (
          <ActivityIndicator color={Palette.lavender} />
        )}
      </View>
    );
  }

  return (
    <FlatList
      data={posts}
      keyExtractor={(post) => post.id}
      contentContainerStyle={[styles.list, { paddingTop: top + Spacing.three }]}
      scrollIndicatorInsets={{ top }}
      progressViewOffset={top}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
      onEndReached={() => void loadMore()}
      onEndReachedThreshold={0.5}
      ListEmptyComponent={
        <View style={styles.empty}>
          <ThemedText themeColor="textSecondary" style={styles.emptyText}>
            {onEmptyAction
              ? t('home.followingEmpty', {}, "You don't follow anyone yet. Check out For you.")
              : t('feed.empty', {}, 'No photos yet. Check back soon.')}
          </ThemedText>
          {onEmptyAction ? <Button variant="ghost" compact title={t('home.tabs.forYou', {}, 'For you')} onPress={onEmptyAction} /> : null}
        </View>
      }
      ListFooterComponent={loadingMore ? <ActivityIndicator color={Palette.lavender} /> : undefined}
      renderItem={({ item }) => <StreakPost post={item} busy={pending === item.id} onFollow={toggleFollow} onJoin={join} onFire={toggleFire} />}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Palette.bg },
  hidden: { display: 'none' },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  list: { paddingHorizontal: Spacing.three, paddingBottom: TAB_BAR_HEIGHT + Spacing.six, gap: Spacing.four, flexGrow: 1 },
  empty: { alignItems: 'center', gap: Spacing.three, marginTop: Spacing.five },
  emptyText: { textAlign: 'center' },
  header: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: Spacing.three, paddingBottom: 12, gap: Spacing.two },
  headerFallback: { backgroundColor: 'rgba(7, 7, 12, 0.92)', borderBottomWidth: 1, borderBottomColor: Palette.glassStroke },
  top: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  brand: { color: Palette.ink, fontSize: 26, fontWeight: 900, fontFamily: Fonts.rounded, letterSpacing: -1 },
  best: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bestCount: { color: Palette.lavender, fontSize: 15, fontWeight: 800, fontFamily: Fonts.rounded },
  segment: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: Radius.pill,
    backgroundColor: Palette.glassHighlight,
    borderWidth: 1,
    borderColor: Palette.glassStroke,
  },
  thumb: { position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: Radius.pill, backgroundColor: Palette.ink },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 9 },
  segmentLabel: { color: Palette.inkMuted, fontSize: 15, fontWeight: 600 },
});
