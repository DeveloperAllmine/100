import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { getFollows } from '@/lib/api';

/** Bir kişinin takipçileri ya da takip ettikleri; satıra dokununca o kişinin profili açılır. */
export default function FollowsScreen() {
  const { id, kind } = useLocalSearchParams<{ id: string; kind: 'followers' | 'following' }>();
  const { t } = useTranslationOTA();
  /** undefined = yükleniyor */
  const [users, setUsers] = useState<Awaited<ReturnType<typeof getFollows>> | undefined>(undefined);
  const [failed, setFailed] = useState(false);

  const load = useCallback(
    () =>
      getFollows(id, kind === 'following' ? 'following' : 'followers').then(
        (list) => {
          setFailed(false);
          setUsers(list);
        },
        () => setFailed(true),
      ),
    [id, kind],
  );
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: kind === 'following' ? t('profile.following', {}, 'Following') : t('profile.followers', {}, 'Followers'),
          headerShadowVisible: false,
          headerBackTitle: t('feed.back', {}, 'Back'),
        }}
      />
      {users === undefined ? (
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
      ) : (
        <ScrollView style={styles.fill} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
          {users.length === 0 ? (
            <ThemedText themeColor="textSecondary" style={styles.none}>
              {kind === 'following' ? t('profile.noFollowing', {}, 'Not following anyone yet.') : t('profile.noFollowers', {}, 'No followers yet.')}
            </ThemedText>
          ) : null}
          {users.map((user) => (
            <Pressable
              key={user.userId}
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/user/[id]', params: { id: user.userId } })}
              style={styles.row}>
              <Avatar name={user.name} url={user.avatarUrl} size={40} />
              <ThemedText style={styles.nick}>@{user.name}</ThemedText>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Palette.bg },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  content: { padding: Spacing.three, paddingBottom: Spacing.six, gap: Spacing.three },
  none: { textAlign: 'center', marginTop: Spacing.three },
  nick: { fontWeight: 600 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.line,
    backgroundColor: Palette.surface,
  },
});
