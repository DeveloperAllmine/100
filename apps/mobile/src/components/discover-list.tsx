import { useFocusEffect } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ChallengeCard, type Card } from '@/components/user-profile';
import { Palette, Spacing } from '@/constants/theme';
import { joinChallenge, listChallenges } from '@/lib/api';

/** Katılabileceğin yeni public challenge'lar, yeni olan önce. Keşfet'te arama boşken görünür. */
export function DiscoverList() {
  const { t } = useTranslationOTA();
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
    <>
      <ThemedText type="smallBold">{t('discover.subtitle', {}, 'New public challenges you can join')}</ThemedText>
      {cards?.map((item) => <ChallengeCard key={item.id} card={item} busy={busy === item.id} onJoin={() => void join(item)} />)}
      {cards?.length ? null : (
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
      )}
    </>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: Spacing.three, paddingTop: Spacing.six },
  center: { textAlign: 'center' },
});
