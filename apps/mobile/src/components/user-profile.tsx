import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { display, Palette, Radius, Spacing, text } from '@/constants/theme';
import { getMyComments, getUser, joinChallenge, listChallenges, setAvatar, setFollowing, type MyComment } from '@/lib/api';
import { auth, useUser } from '@/lib/auth';

import { Avatar } from './avatar';
import { Button } from './button';
import { CommentsSheet } from './comments-sheet';
import { TAB_BAR_HEIGHT } from './glass-tab-bar';
import { Segment } from './segment';
import { StreakBar } from './streak-bar';
import { timeAgo } from './streak-post';
import { ThemedText } from './themed-text';

type Data = Awaited<ReturnType<typeof getUser>>;
export type Card = Omit<Data['challenges'][number], 'dayNumber'> & {
  /** Sahibinin günü; keşfette bilinmiyor */
  dayNumber?: number;
  requested?: boolean;
  /** Kendi profilinde: senin serin ve bugünün fotoğrafı */
  mine?: { streak: number; uploadedToday: boolean };
};

const TOTAL_DAYS = 100;

/** Bir kişinin profili: fotoğraf, sayılar, takip ve challenge'ları. Kendi profilinde fotoğraf değiştirilir. */
export function UserProfile({ id }: { id: string }) {
  const { t } = useTranslationOTA();
  const me = useUser();
  const own = me?.id === id;
  /** undefined = yükleniyor */
  const [data, setData] = useState<(Data & { challenges: Card[] }) | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  /** Yalnızca kendi profilinde: başkalarına yazdığın yorumlar */
  const [comments, setComments] = useState<MyComment[]>([]);
  const [tab, setTab] = useState<'challenges' | 'comments'>('challenges');
  /** Yorumları açık olan fotoğraf */
  const [thread, setThread] = useState<string | null>(null);

  // Kendi profilinde challenge'lar senin ilerlemenle gelir: gün, seri ve bugün yüklenip yüklenmediği.
  const load = useCallback(
    () =>
      Promise.all([getUser(id), own ? listChallenges() : null, own ? getMyComments() : []]).then(
        ([result, lists, mine]) => {
          setFailed(false);
          setComments(mine);
          setData(
            lists
              ? {
                  ...result,
                  // Başlanmamış (fotoğrafı olmayan) challenge'lar profilde görünmez; ana sayfada durur.
                  challenges: lists.mine.filter(({ progress }) => progress.completed > 0).map(({ progress, ...card }) => ({
                    ...card,
                    dayNumber: progress.dayNumber,
                    joined: true,
                    mine: { streak: progress.streak, uploadedToday: progress.uploadedToday },
                  })),
                }
              : result,
          );
        },
        () => setFailed(true),
      ),
    [id, own],
  );
  // Challenge ekranından dönünce (fotoğraf, katılma) güncel olsun.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const run = async (key: string, task: () => Promise<void>) => {
    setBusy(key);
    try {
      await task();
    } catch (error) {
      console.warn(error);
      Alert.alert(t('common.error'));
    } finally {
      setBusy(null);
    }
  };

  const toggleFollow = () =>
    run('follow', async () => {
      if (!data) return;
      const following = !data.profile.following;
      await setFollowing(id, following);
      const followerCount = data.profile.followerCount + (following ? 1 : -1);
      setData({ ...data, profile: { ...data.profile, following, followerCount } });
    });

  const changePhoto = () =>
    run('avatar', async () => {
      // Sunucu HEIC kabul etmez; "Compatible" iOS seçicisine fotoğrafı JPEG'e çevirtir.
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      const asset = result.assets?.[0];
      if (result.canceled || !asset) return;
      const { avatarUrl } = await setAvatar(asset.uri);
      setData((current) => current && { ...current, profile: { ...current.profile, avatarUrl } });
    });

  const join = (card: Card) =>
    run(card.id, async () => {
      const challenge = await joinChallenge(card.id);
      setData(
        (current) =>
          current && {
            ...current,
            challenges: current.challenges.map((item) =>
              item.id === card.id ? { ...item, joined: !!challenge.progress, requested: challenge.requested, memberCount: challenge.memberCount } : item,
            ),
          },
      );
    });

  if (data === undefined) {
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

  const { profile } = data;
  const challenges: Card[] = data.challenges;
  const furthest = Math.max(0, ...challenges.map((challenge) => challenge.dayNumber ?? 0));
  // Own profile: best active streak, same number as the home header. Others: furthest day (API has no streaks for them).
  const best = own ? Math.max(0, ...challenges.map((challenge) => challenge.mine?.streak ?? 0)) : 0;
  const pill = own ? (best ? t('home.streak', { count: best }) : null) : furthest ? t('profile.dayPill', { day: furthest }, `Day ${furthest}`) : null;

  return (
    // automatic: iOS keeps content below the transparent header on user pages and below the status bar on the tab.
    <ScrollView style={styles.fill} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <View style={styles.head}>
        <Pressable
          disabled={!own || busy === 'avatar'}
          onPress={changePhoto}
          accessibilityRole={own ? 'button' : 'image'}
          accessibilityLabel={own ? t('profile.changePhoto', {}, 'Change profile photo') : profile.name}>
          <Avatar name={profile.name} url={profile.avatarUrl} size={104} />
          {own ? (
            <View style={styles.camera}>
              {busy === 'avatar' ? <ActivityIndicator size="small" color={Palette.onBright} /> : <SymbolView name="camera.fill" size={14} tintColor={Palette.onBright} />}
            </View>
          ) : null}
        </Pressable>
        {pill ? (
          <View style={styles.pill}>
            <SymbolView name="flame.fill" size={13} tintColor={Palette.onViolet} />
            <Text style={styles.pillText}>{pill}</Text>
          </View>
        ) : null}
        <ThemedText style={styles.name}>@{profile.name}</ThemedText>
        {profile.followsYou ? (
          <ThemedText type="small" themeColor="textSecondary">
            {t('profile.followsYou', {}, 'Follows you')}
          </ThemedText>
        ) : null}
      </View>

      <View style={styles.stats}>
        {(
          [
            [challenges.length, t('profile.challenges', {}, 'Challenges'), undefined],
            [profile.followerCount, t('profile.followers', {}, 'Followers'), 'followers'],
            [profile.followingCount, t('profile.following', {}, 'Following'), 'following'],
          ] as const
        ).map(([count, label, kind]) => (
          // Takipçi ve takip sayıları listeyi açar.
          <Pressable
            key={label}
            style={styles.stat}
            disabled={!kind}
            accessibilityRole={kind ? 'button' : undefined}
            accessibilityLabel={`${count} ${label}`}
            onPress={() => kind && router.push({ pathname: '/user/follows', params: { id, kind } })}>
            <Text style={styles.statCount}>{count}</Text>
            <ThemedText type="small" themeColor="textSecondary">
              {label}
            </ThemedText>
          </Pressable>
        ))}
      </View>

      {own ? null : (
        <Button
          variant={profile.following ? 'ghost' : 'primary'}
          title={profile.following ? t('feed.unfollow', {}, 'Following') : t('feed.follow', {}, 'Follow')}
          loading={busy === 'follow'}
          onPress={() => void toggleFollow()}
        />
      )}

      {own ? (
        <Segment
          value={tab}
          onChange={setTab}
          options={[
            ['challenges', t('profile.challenges', {}, 'Challenges')],
            ['comments', t('profile.comments', {}, 'Comments')],
          ]}
        />
      ) : null}

      {tab === 'comments' ? (
        <>
          {comments.length === 0 ? (
            <ThemedText themeColor="textSecondary" style={styles.none}>
              {t('profile.noComments', {}, "You haven't commented on anyone's photo yet.")}
            </ThemedText>
          ) : null}
          {comments.map((comment) => (
            <Pressable key={comment.id} accessibilityRole="button" onPress={() => setThread(comment.photoId)} style={[styles.card, styles.cardRow]}>
              <Image source={comment.photoUrl} style={styles.thumb} contentFit="cover" />
              <View style={styles.fillRow}>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  @{comment.ownerName} · {comment.challengeTitle} · {timeAgo(comment.createdAt, t)}
                </ThemedText>
                <ThemedText numberOfLines={4}>{comment.body}</ThemedText>
              </View>
            </Pressable>
          ))}
          <CommentsSheet photoId={thread} onClose={() => setThread(null)} onAdded={() => void load()} />
        </>
      ) : (
        <>
          {challenges.length === 0 ? (
            <ThemedText themeColor="textSecondary" style={styles.none}>
              {t('profile.noChallenges', {}, 'Not in any challenge yet.')}
            </ThemedText>
          ) : null}
          {challenges.map((card) => (
            <ChallengeCard key={card.id} card={card} busy={busy === card.id} onJoin={() => void join(card)} />
          ))}
        </>
      )}

      {own ? (
        <Pressable accessibilityRole="button" onPress={() => void auth.logout()} style={styles.signOut}>
          <ThemedText type="small" themeColor="textSecondary">
            {t('home.signOut')}
          </ThemedText>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

/** Profildeki challenge: sahibinin günü, ilerleme ve katılma. */
export function ChallengeCard({ card, busy, onJoin }: { card: Card; busy: boolean; onJoin: () => void }) {
  const { t } = useTranslationOTA();
  const done = (card.dayNumber ?? 0) >= TOTAL_DAYS;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/challenge/[id]', params: { id: card.id } })}
      style={({ pressed }) => [styles.card, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
      <View style={styles.cardRow}>
        {card.dayNumber === undefined ? null : (
          <View style={[styles.day, done && { backgroundColor: Palette.sky }]}>
            <Text style={[styles.dayLabel, done && { color: Palette.onBright }]}>{t('feed.dayBadge', {}, 'DAY')}</Text>
            <Text style={[styles.dayNumber, done && { color: Palette.onBright }]}>{card.dayNumber}</Text>
          </View>
        )}
        <View style={styles.fillRow}>
          <ThemedText style={styles.cardTitle} numberOfLines={2}>
            {card.title}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {card.visibility === 'private' ? '🔒 ' : ''}
            {t('challenge.meta', { owner: card.ownerName ?? '', count: card.memberCount }, `by ${card.ownerName ?? ''} · ${card.memberCount} joined`)}
          </ThemedText>
          {card.mine ? (
            <View style={styles.joined}>
              {card.mine.streak ? (
                <>
                  <SymbolView name="flame.fill" size={14} tintColor={Palette.lavender} />
                  <Text style={[styles.joinedText, { color: Palette.lavender }]}>{t('home.streak', { count: card.mine.streak })}</Text>
                </>
              ) : null}
              <Text style={[styles.joinedText, { color: card.mine.uploadedToday ? Palette.sky : Palette.inkMuted }]}>
                {card.mine.streak ? ' · ' : ''}
                {card.mine.uploadedToday ? t('profile.uploadedToday', {}, 'Done today') : t('home.upload')}
              </Text>
            </View>
          ) : card.joined ? (
            <View style={styles.joined}>
              <SymbolView name="checkmark.circle.fill" size={14} tintColor={Palette.sky} />
              <Text style={styles.joinedText}>{t('profile.joined', {}, 'You joined')}</Text>
            </View>
          ) : null}
        </View>
        {card.joined ? null : card.requested ? (
          <ThemedText type="small" themeColor="textSecondary">
            {t('challenge.requested', {}, 'Requested')}
          </ThemedText>
        ) : (
          <Button
            compact
            variant="sky"
            loading={busy}
            onPress={onJoin}
            title={card.visibility === 'private' ? t('challenge.request', {}, 'Request to join') : t('challenge.join', {}, 'Join')}
          />
        )}
      </View>
      {card.dayNumber === undefined ? null : <StreakBar day={card.dayNumber} total={TOTAL_DAYS} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Palette.bg },
  fillRow: { flex: 1, minWidth: 0, gap: 2 },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  content: { padding: Spacing.three, paddingBottom: TAB_BAR_HEIGHT + Spacing.six, gap: Spacing.three },
  head: { alignItems: 'center', gap: Spacing.one },
  camera: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Palette.ink,
    borderWidth: 3,
    borderColor: Palette.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: -14,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    backgroundColor: Palette.violet,
  },
  pillText: { color: Palette.onViolet, fontWeight: 800, ...display(13) },
  name: { fontSize: 20, lineHeight: 26, fontWeight: 700, marginTop: Spacing.one },
  stats: { flexDirection: 'row', paddingVertical: Spacing.three, borderTopWidth: 1, borderBottomWidth: 1, borderColor: Palette.line },
  stat: { flex: 1, alignItems: 'center' },
  statCount: { color: Palette.ink, lineHeight: 32, fontWeight: 800, ...display(28) },
  none: { textAlign: 'center', marginTop: Spacing.three },
  card: { backgroundColor: Palette.surface, borderWidth: 1, borderColor: Palette.line, borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.three },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  thumb: { width: 56, height: 70, borderRadius: Radius.md, backgroundColor: Palette.surfaceRaised },
  cardTitle: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
  day: { width: 64, height: 64, borderRadius: Radius.md, backgroundColor: Palette.violet, alignItems: 'center', justifyContent: 'center' },
  dayLabel: { color: Palette.onViolet, fontWeight: 800, letterSpacing: 0.8, ...text(10) },
  dayNumber: { color: Palette.onViolet, lineHeight: 28, fontWeight: 900, ...display(26) },
  joined: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  joinedText: { color: Palette.sky, fontWeight: 700, ...text(13) },
  signOut: { alignSelf: 'center', padding: Spacing.two },
});
