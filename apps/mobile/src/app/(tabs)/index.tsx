import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { CommentsSheet } from '@/components/comments-sheet';
import { TAB_BAR_HEIGHT } from '@/components/glass-tab-bar';
import { Segment } from '@/components/segment';
import { StreakPost } from '@/components/streak-post';
import { ThemedText } from '@/components/themed-text';
import { display, Palette, Spacing } from '@/constants/theme';
import { dueToday, getFeed, joinChallenge, listChallenges, setFire, setFollowing, type FeedPost, type FeedTab } from '@/lib/api';

type Mine = Awaited<ReturnType<typeof listChallenges>>['mine'];

/** Uygulama her açıldığında bir kez, eksik fotoğraf varsa Bugün sekmesi ilk gelir. */
let launchChecked = false;

export default function HomeScreen() {
  const { t } = useTranslationOTA();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<FeedTab>('foryou');
  const [headerHeight, setHeaderHeight] = useState(0);
  /** "100" satırının yüksekliği; akış aşağı kaydıkça başlık bu kadar yukarı çekilir, sekmeler üstte kalır. */
  const [rowHeight, setRowHeight] = useState(0);
  const distance = rowHeight ? rowHeight + Spacing.two : 0;
  /** Başlığın o an ne kadar çekildiği: 0 = tam açık, distance = yalnız sekmeler */
  const collapse = useSharedValue(0);
  const barStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -collapse.value }] }));
  // Yolun yarısında tamamen söner: saatin ve Dynamic Island'ın altına yarı saydam girmesin.
  const rowStyle = useAnimatedStyle(() => ({ opacity: distance ? Math.max(0, 1 - (2 * collapse.value) / distance) : 1 }));
  // Öbür akış en üstte olabilir: sekme değişince başlık geri açılır.
  const changeTab = (next: FeedTab) => {
    collapse.value = withTiming(0, { duration: 200 });
    setTab(next);
  };
  const [mine, setMine] = useState<Mine>([]);

  const reload = useCallback(
    () =>
      listChallenges().then(
        (lists) => {
          setMine(lists.mine);
          if (launchChecked) return;
          launchChecked = true;
          if (dueToday(lists.mine).length) router.navigate('/today');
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
  const glass = isGlassEffectAPIAvailable();
  const Bar = glass ? GlassView : View;

  return (
    <View style={styles.fill}>
      {(['following', 'foryou'] as const).map((key) => (
        // İki akış da açık kalır: sekme değişince kaydırma yeri kaybolmaz.
        // Gizli akış display:none değil saydam: yeniden yerleşim sekme animasyonunu dondurmasın.
        <View
          key={key}
          style={[StyleSheet.absoluteFill, styles.fill, key !== tab && styles.hidden]}
          pointerEvents={key === tab ? 'auto' : 'none'}
          accessibilityElementsHidden={key !== tab}
          importantForAccessibility={key === tab ? 'auto' : 'no-hide-descendants'}>
          <FeedList
            tab={key}
            active={key === tab}
            top={headerHeight}
            collapse={collapse}
            distance={distance}
            onEmptyAction={key === 'following' ? () => changeTab('foryou') : undefined}
          />
        </View>
      ))}

      <Animated.View style={[styles.headerWrap, barStyle]}>
      <Bar
        {...(glass ? { glassEffectStyle: 'regular' as const, colorScheme: 'dark' as const } : {})}
        style={[styles.header, { paddingTop: insets.top + Spacing.two }, !glass && styles.headerFallback]}
        onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
        <Animated.View style={[styles.top, rowStyle]} onLayout={(event) => setRowHeight(event.nativeEvent.layout.height)}>
          <Text style={styles.brand} accessibilityRole="header">
            100
          </Text>
          <View style={styles.actions}>
            {best ? (
              <View style={styles.best} accessible accessibilityLabel={t('home.streak', { count: best })}>
                <SymbolView name="flame.fill" size={16} tintColor={Palette.lavender} />
                <Text style={styles.bestCount}>{best}</Text>
              </View>
            ) : null}
          </View>
        </Animated.View>
        <Segment
          value={tab}
          onChange={changeTab}
          options={[
            ['foryou', t('home.tabs.forYou', {}, 'For you')],
            ['following', t('home.tabs.following', {}, 'Following')],
          ]}
        />
      </Bar>
      </Animated.View>
    </View>
  );
}

/** Bir sekmenin sonsuz akışı. */
function FeedList({
  tab,
  top,
  active,
  collapse,
  distance,
  onEmptyAction,
}: {
  tab: FeedTab;
  top: number;
  active: boolean;
  collapse: SharedValue<number>;
  distance: number;
  onEmptyAction?: () => void;
}) {
  const { t } = useTranslationOTA();
  // Kaydırılan kadar daralır, ters yöne kaydırınca hemen geri açılır; en üstte hep açık.
  const onScroll = useAnimatedScrollHandler<{ prev?: number }>((event, context) => {
    const y = event.contentOffset.y;
    const delta = y - (context.prev ?? y);
    context.prev = y;
    collapse.set(y <= 0 ? 0 : Math.min(distance, Math.max(0, collapse.get() + delta)));
  });
  /** undefined = ilk sayfa yükleniyor */
  const [posts, setPosts] = useState<FeedPost[] | undefined>(undefined);
  /** Sonraki sayfanın imleci; null = son sayfa */
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  /** İsteği süren gönderinin kişisi ya da challenge'ı */
  const [pending, setPending] = useState<string | null>(null);
  /** Yorumları açık olan fotoğraf */
  const [commenting, setCommenting] = useState<string | null>(null);
  const openComments = useCallback((post: FeedPost) => setCommenting(post.id), []);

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
    <>
    <Animated.FlatList
      data={posts}
      onScroll={onScroll}
      scrollEventThrottle={16}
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
      renderItem={({ item }) => <StreakPost post={item} busy={pending === item.id} onFollow={toggleFollow} onJoin={join} onFire={toggleFire} onComment={openComments} />}
    />
    <CommentsSheet
      photoId={commenting}
      onClose={() => setCommenting(null)}
      onAdded={(photoId) => setPosts((current) => current?.map((item) => (item.id === photoId ? { ...item, commentCount: item.commentCount + 1 } : item)))}
    />
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Palette.bg },
  hidden: { opacity: 0 },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  list: { paddingHorizontal: Spacing.three, paddingBottom: TAB_BAR_HEIGHT + Spacing.six, gap: Spacing.four, flexGrow: 1 },
  empty: { alignItems: 'center', gap: Spacing.three, marginTop: Spacing.five },
  emptyText: { textAlign: 'center' },
  headerWrap: { position: 'absolute', top: 0, left: 0, right: 0 },
  header: { paddingHorizontal: Spacing.three, paddingBottom: 12, gap: Spacing.two },
  headerFallback: { backgroundColor: 'rgba(7, 7, 12, 0.92)', borderBottomWidth: 1, borderBottomColor: Palette.glassStroke },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  brand: { color: Palette.ink, fontWeight: 900, letterSpacing: -1, ...display(26) },
  best: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bestCount: { color: Palette.lavender, fontWeight: 800, ...display(15) },
});
