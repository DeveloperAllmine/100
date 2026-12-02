import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getUser, setFollowing } from '@/lib/api';
import { useUser } from '@/lib/auth';

type Data = Awaited<ReturnType<typeof getUser>>;

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslationOTA();
  const theme = useTheme();
  const me = useUser();
  /** undefined = yükleniyor */
  const [data, setData] = useState<Data | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      getUser(id).then(
        (result) => {
          setFailed(false);
          setData(result);
        },
        () => setFailed(true),
      ),
    [id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const toggleFollow = async () => {
    if (!data) return;
    const following = !data.profile.following;
    setBusy(true);
    try {
      await setFollowing(id, following);
      const followerCount = data.profile.followerCount + (following ? 1 : -1);
      setData({ ...data, profile: { ...data.profile, following, followerCount } });
    } catch {
      Alert.alert(t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const header = <Stack.Screen options={{ headerShown: true, title: data?.profile.name ?? '', headerBackTitle: t('feed.back', {}, 'Back') }} />;

  if (data === undefined) {
    return (
      <ThemedView style={[styles.fill, styles.center]}>
        {header}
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
      </ThemedView>
    );
  }

  const { profile, challenges } = data;
  const row = [styles.row, { backgroundColor: theme.backgroundElement }];

  return (
    <ThemedView style={styles.fill}>
      {header}
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <ThemedText type="subtitle">{profile.name}</ThemedText>
          {profile.followsYou ? (
            <ThemedText type="small" themeColor="textSecondary" style={[styles.badge, { backgroundColor: theme.backgroundElement }]}>
              {t('profile.followsYou', {}, 'Follows you')}
            </ThemedText>
          ) : null}
        </View>
        <View style={styles.counts}>
          {[
            [profile.followerCount, t('profile.followers', {}, 'Followers')],
            [profile.followingCount, t('profile.following', {}, 'Following')],
          ].map(([count, label]) => (
            <View key={label} accessible accessibilityLabel={`${count} ${label}`}>
              <ThemedText type="smallBold">{count}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {label}
              </ThemedText>
            </View>
          ))}
        </View>
        {profile.userId === me?.id ? null : (
          <Button
            title={profile.following ? t('feed.unfollow', {}, 'Unfollow') : t('feed.follow', {}, 'Follow')}
            loading={busy}
            onPress={() => void toggleFollow()}
          />
        )}

        <ThemedText type="smallBold">{t('profile.challenges', {}, 'Challenges')}</ThemedText>
        {challenges.length === 0 ? <ThemedText themeColor="textSecondary">{t('profile.noChallenges', {}, 'Not in any challenge yet.')}</ThemedText> : null}
        {challenges.map((challenge) => (
          <Pressable
            key={challenge.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/challenge/[id]', params: { id: challenge.id } })}
            style={row}>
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
          </Pressable>
        ))}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  content: { padding: Spacing.three, gap: Spacing.three, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  badge: { paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  counts: { flexDirection: 'row', gap: Spacing.four },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: 16 },
});
