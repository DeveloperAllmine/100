import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { getFeed, setFollowing, type FeedPost } from '@/lib/api';

export default function FeedScreen() {
  const { t } = useTranslationOTA();
  /** undefined = ilk sayfa yükleniyor */
  const [posts, setPosts] = useState<FeedPost[] | undefined>(undefined);
  /** Sonraki sayfanın imleci; null = son sayfa */
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  /** Takip isteği süren kullanıcı */
  const [pending, setPending] = useState<string | null>(null);

  const load = () =>
    getFeed().then(
      (page) => {
        setFailed(false);
        setPosts(page.posts);
        setNext(page.next);
      },
      () => setFailed(true),
    );
  useEffect(() => {
    void load();
  }, []);

  const loadMore = async () => {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await getFeed(next);
      setPosts((current) => [...(current ?? []), ...page.posts]);
      setNext(page.next);
    } catch {
      // Liste yerinde kalır; sona yeniden kaydırınca tekrar denenir.
    } finally {
      setLoadingMore(false);
    }
  };

  const toggleFollow = async (post: FeedPost) => {
    setPending(post.userId);
    try {
      await setFollowing(post.userId, !post.following);
      // Aynı kişinin bütün gönderileri birlikte güncellenir.
      setPosts((current) => current?.map((item) => (item.userId === post.userId ? { ...item, following: !post.following } : item)));
    } catch {
      Alert.alert(t('common.error'));
    } finally {
      setPending(null);
    }
  };

  return (
    <ThemedView style={styles.fill}>
      <Stack.Screen options={{ headerShown: true, title: t('feed.title', {}, 'Feed'), headerBackTitle: t('feed.back', {}, 'Back') }} />
      {posts === undefined ? (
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
            <ActivityIndicator />
          )}
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(post) => post.id}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.list}
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              {t('feed.empty', {}, 'No photos yet. Check back soon.')}
            </ThemedText>
          }
          ListFooterComponent={loadingMore ? <ActivityIndicator /> : undefined}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/user/[id]', params: { id: item.userId } })} style={styles.fill}>
                  <ThemedText type="smallBold">{item.name}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {item.challengeTitle} · {t('feed.day', { day: item.dayNumber }, `Day ${item.dayNumber}`)}
                  </ThemedText>
                </Pressable>
                <Button
                  title={item.following ? t('feed.unfollow', {}, 'Unfollow') : t('feed.follow', {}, 'Follow')}
                  loading={pending === item.userId}
                  onPress={() => void toggleFollow(item)}
                />
              </View>
              <Image
                source={item.url}
                style={styles.photo}
                contentFit="cover"
                transition={150}
                accessibilityLabel={t('feed.photoLabel', { name: item.name, day: item.dayNumber }, `Photo by ${item.name}, day ${item.dayNumber}`)}
              />
            </View>
          )}
        />
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  list: { padding: Spacing.three, gap: Spacing.four, flexGrow: 1 },
  empty: { textAlign: 'center', marginTop: Spacing.four },
  card: { gap: Spacing.two },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 16 },
});
