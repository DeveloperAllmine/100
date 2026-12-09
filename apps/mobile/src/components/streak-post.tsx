import { Image } from 'expo-image';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { display, Palette, Radius, Spacing, text } from '@/constants/theme';
import type { FeedPost } from '@/lib/api';

import { Avatar } from './avatar';
import { Button } from './button';
import { StreakBar } from './streak-bar';
import { ThemedText } from './themed-text';

const TOTAL_DAYS = 100;

/** Akıştaki tek birim: bir kişinin bir challenge'daki günlük streak fotoğrafı. */
export const StreakPost = memo(function StreakPost({
  post,
  busy,
  onFollow,
  onJoin,
  onFire,
  onComment,
}: {
  post: FeedPost;
  /** Bu kişiyle ilgili istek sürüyor (takip ya da katılma) */
  busy: boolean;
  onFollow: (post: FeedPost) => void;
  onJoin: (post: FeedPost) => void;
  onFire: (post: FeedPost) => void;
  onComment: (post: FeedPost) => void;
}) {
  const { t } = useTranslationOTA();
  const openUser = () => router.push({ pathname: '/user/[id]', params: { id: post.userId } });
  const openChallenge = () => router.push({ pathname: '/challenge/[id]', params: { id: post.challengeId } });

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Pressable accessibilityRole="link" onPress={openUser}>
          <Avatar name={post.name} url={post.avatarUrl} size={44} />
        </Pressable>
        <View style={styles.who}>
          <Pressable accessibilityRole="link" onPress={openUser}>
            <ThemedText style={styles.nick}>@{post.name}</ThemedText>
          </Pressable>
          <Pressable accessibilityRole="link" onPress={openChallenge}>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {post.challengeTitle} · {timeAgo(post.createdAt, t)}
            </ThemedText>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => onFollow(post)} hitSlop={8}>
          <Text style={[styles.follow, post.following && { color: Palette.inkMuted }]}>
            {post.following ? t('feed.unfollow', {}, 'Following') : t('feed.follow', {}, 'Follow')}
          </Text>
        </Pressable>
      </View>

      <Pressable onPress={openChallenge} accessibilityRole="imagebutton">
        <Image
          source={post.url}
          style={styles.photo}
          contentFit="cover"
          transition={200}
          accessibilityLabel={t('feed.photoLabel', { name: post.name, day: post.dayNumber }, `Photo by ${post.name}, day ${post.dayNumber}`)}
        />
        <View style={styles.badge}>
          <SymbolView name="flame.fill" size={16} tintColor={Palette.lavender} />
          <Text style={styles.badgeLabel}>{t('feed.dayBadge', {}, 'DAY')}</Text>
          <Text style={styles.badgeDay}>{post.dayNumber}</Text>
          <Text style={styles.badgeTotal}>/{TOTAL_DAYS}</Text>
        </View>
      </Pressable>

      <View style={styles.reactions}>
        <FireButton post={post} onFire={onFire} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('feed.comment', { count: post.commentCount }, `Comments, ${post.commentCount}`)}
          onPress={() => onComment(post)}
          hitSlop={8}
          style={styles.fire}>
          <SymbolView name="bubble.left" size={24} tintColor={Palette.ink} />
          {post.commentCount ? <Text style={styles.fireCount}>{post.commentCount}</Text> : null}
        </Pressable>
      </View>

      <View style={styles.progress}>
        <StreakBar day={post.dayNumber} total={TOTAL_DAYS} />
        <View style={styles.meta}>
          <ThemedText type="small" themeColor="textSecondary">
            {t('feed.percent', { percent: post.dayNumber }, `${post.dayNumber}% done`)}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('feed.left', { count: TOTAL_DAYS - post.dayNumber }, `${TOTAL_DAYS - post.dayNumber} days to go`)}
          </ThemedText>
        </View>
      </View>

      {post.joined ? null : (
        <View style={styles.actions}>
          <Button compact variant="sky" title={t('feed.join', {}, 'Join too')} loading={busy} onPress={() => onJoin(post)} />
        </View>
      )}
    </View>
  );
});

/** Alev (beğeni): basınca dolar ve kısa bir zıplama yapar. */
function FireButton({ post, onFire }: { post: FeedPost; onFire: (post: FeedPost) => void }) {
  const { t } = useTranslationOTA();
  const scale = useSharedValue(1);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const press = () => {
    if (!post.fired) scale.set(withSequence(withTiming(1.35, { duration: 110 }), withSpring(1, { damping: 6, stiffness: 220 })));
    onFire(post);
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: post.fired }}
      accessibilityLabel={t('feed.fire', { count: post.fireCount }, `Fire, ${post.fireCount}`)}
      onPress={press}
      hitSlop={8}
      style={styles.fire}>
      <Animated.View style={pop}>
        <SymbolView name={post.fired ? 'flame.fill' : 'flame'} size={26} tintColor={post.fired ? Palette.lavender : Palette.ink} />
      </Animated.View>
      {post.fireCount ? <Text style={[styles.fireCount, post.fired && { color: Palette.lavender }]}>{post.fireCount}</Text> : null}
    </Pressable>
  );
}

/** "2 sa", "3 g" gibi kısa süre; saat dilimi önemsiz. */
export function timeAgo(iso: string, t: ReturnType<typeof useTranslationOTA>['t']) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 60) return t('feed.minutesAgo', { count: minutes }, `${minutes}m`);
  if (minutes < 60 * 24) return t('feed.hoursAgo', { count: Math.round(minutes / 60) }, `${Math.round(minutes / 60)}h`);
  return t('feed.daysAgo', { count: Math.round(minutes / 1440) }, `${Math.round(minutes / 1440)}d`);
}

const styles = StyleSheet.create({
  card: { backgroundColor: Palette.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: Palette.line, overflow: 'hidden', paddingBottom: Spacing.three },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.three },
  who: { flex: 1 },
  nick: { fontSize: 16, lineHeight: 21, fontWeight: 600 },
  follow: { color: Palette.sky, fontWeight: 700, ...text(14) },
  photo: { width: '100%', aspectRatio: 4 / 5, backgroundColor: Palette.surfaceRaised },
  badge: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: 6,
    paddingLeft: 8,
    paddingRight: 12,
    borderRadius: Radius.md,
    backgroundColor: 'rgba(22, 22, 34, 0.78)',
    borderWidth: 1,
    borderColor: Palette.glassStroke,
  },
  badgeLabel: { color: Palette.ink, fontWeight: 800, letterSpacing: 0.9, ...text(11) },
  badgeDay: { color: Palette.ink, lineHeight: 32, fontWeight: 800, letterSpacing: -0.5, ...display(28) },
  badgeTotal: { color: Palette.inkMuted, fontWeight: 700, ...display(14) },
  reactions: { flexDirection: 'row', gap: Spacing.four, paddingHorizontal: Spacing.three, paddingTop: Spacing.three },
  fire: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fireCount: { color: Palette.ink, fontWeight: 700, ...display(15) },
  progress: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two, gap: Spacing.one },
  meta: { flexDirection: 'row', justifyContent: 'space-between' },
  actions: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, alignItems: 'flex-end' },
});
