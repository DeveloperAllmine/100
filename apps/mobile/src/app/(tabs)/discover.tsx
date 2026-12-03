import { useFocusEffect } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { TAB_BAR_HEIGHT } from '@/components/glass-tab-bar';
import { ThemedText } from '@/components/themed-text';
import { ChallengeCard, type Card } from '@/components/user-profile';
import { Palette, Spacing } from '@/constants/theme';
import { joinChallenge, listChallenges } from '@/lib/api';

/** Katılabileceğin yeni public challenge'lar, yeni olan önce. */
export default function DiscoverScreen() {
  const { t } = useTranslationOTA();
  const insets = useSafeAreaInsets();
  /** undefined = yükleniyor */
  const [cards, setCards] = useState<Card[] | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(
    () =>
      listChallenges().then(
        // shortcut: API keşfe private'ları da koyar ve 20 ile sınırlar; çok challenge olunca sayfalı public uç gerekir.
        ({ discover }) => {
          setFailed(false);
          setCards(discover.filter((card) => card.visibility === 'public').map((card) => ({ ...card, joined: false })));
        },
        () => setFailed(true),
      ),
    [],
  );
  // Başka ekranda katılınca listeden düşsün.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const join = async (card: Card) => {
    setBusy(card.id);
    try {
      const challenge = await joinChallenge(card.id);
      setCards((current) => current?.map((item) => (item.id === card.id ? { ...item, joined: !!challenge.progress, memberCount: challenge.memberCount } : item)));
    } catch (error) {
      console.warn(error);
      Alert.alert(t('common.error'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <FlatList
      style={styles.fill}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + Spacing.three }]}
      data={cards ?? []}
      keyExtractor={(card) => card.id}
      renderItem={({ item }) => <ChallengeCard card={item} busy={busy === item.id} onJoin={() => void join(item)} />}
      ListHeaderComponent={
        <View style={styles.head}>
          <ThemedText type="subtitle" accessibilityRole="header">
            {t('discover.title', {}, 'Discover')}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('discover.subtitle', {}, 'New public challenges you can join')}
          </ThemedText>
        </View>
      }
      ListEmptyComponent={
        <View style={styles.empty}>
          {failed ? (
            <>
              <ThemedText>{t('common.error')}</ThemedText>
              <Button title={t('common.retry')} onPress={() => void load()} />
            </>
          ) : cards === undefined ? (
            <ActivityIndicator color={Palette.lavender} />
          ) : (
            <ThemedText themeColor="textSecondary" style={styles.center}>
              {t('discover.empty', {}, "You're in every public challenge. Start your own with +.")}
            </ThemedText>
          )}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Palette.bg },
  content: { padding: Spacing.three, paddingBottom: TAB_BAR_HEIGHT + Spacing.six, gap: Spacing.three },
  head: { gap: Spacing.one, marginBottom: Spacing.one },
  empty: { alignItems: 'center', gap: Spacing.three, paddingTop: Spacing.six },
  center: { textAlign: 'center' },
});
