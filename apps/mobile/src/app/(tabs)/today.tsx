import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { TAB_BAR_HEIGHT } from '@/components/glass-tab-bar';
import { ThemedText } from '@/components/themed-text';
import { display, Palette, Radius, Spacing } from '@/constants/theme';
import { dueToday, listChallenges, type ChallengeCard, type Progress } from '@/lib/api';

type Item = ChallengeCard & { progress: Progress };

/** Bugün fotoğrafı eksik challenge'lar; her birine buradan fotoğraf eklenir. Eksik varsa uygulama bu sekmede açılır. */
export default function TodayScreen() {
  const { t } = useTranslationOTA();
  const insets = useSafeAreaInsets();
  /** Eksik olanlar; yüklenenler listede "tamam" olarak kalır. undefined = yükleniyor */
  const [items, setItems] = useState<Item[] | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    () =>
      listChallenges().then(
        ({ mine }) => {
          setFailed(false);
          // Listedekiler güncellenir (yüklenen "tamam" olarak kalır); sekme açık kaldığı için yeni katılınan eksikler sona eklenir.
          setItems((current = []) => [
            ...current.map((item) => mine.find((each) => each.id === item.id) ?? item),
            ...dueToday(mine).filter((each) => !current.some((item) => item.id === each.id)),
          ]);
        },
        () => setFailed(true),
      ),
    [],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const left = items ? dueToday(items).length : 0;

  return (
    <ScrollView style={styles.fill} contentContainerStyle={[styles.content, { paddingTop: insets.top + Spacing.three, paddingBottom: TAB_BAR_HEIGHT + Spacing.six }]}>
      <View style={styles.head}>
        <ThemedText type="subtitle" accessibilityRole="header">
          {t('today.title', {}, 'Today')}
        </ThemedText>
        {items?.length ? (
          <ThemedText type="small" themeColor="textSecondary">
            {left ? t('today.left', { count: left }, `${left} challenges left today`) : t('today.allDone', {}, 'All done for today. See you tomorrow!')}
          </ThemedText>
        ) : null}
      </View>

      {failed ? (
        <View style={styles.center}>
          <ThemedText>{t('common.error')}</ThemedText>
          <Button title={t('common.retry')} onPress={() => void load()} />
        </View>
      ) : items === undefined ? (
        <ActivityIndicator color={Palette.lavender} />
      ) : items.length === 0 ? (
        <ThemedText themeColor="textSecondary">{t('today.allDone', {}, 'All done for today. See you tomorrow!')}</ThemedText>
      ) : (
        items.map((item) => {
          const done = item.progress.uploadedToday;
          return (
            <View key={item.id} style={styles.card}>
              <View style={styles.day}>
                <Text style={styles.dayLabel}>{t('today.day', {}, 'DAY')}</Text>
                <Text style={styles.dayNumber}>{item.progress.dayNumber}</Text>
              </View>
              <View style={styles.body}>
                <ThemedText type="smallBold" numberOfLines={2}>
                  {item.title}
                </ThemedText>
                {item.progress.streak ? (
                  <ThemedText type="small" style={styles.streak}>
                    {t('home.streak', { count: item.progress.streak })}
                  </ThemedText>
                ) : null}
              </View>
              {done ? (
                <SymbolView name="checkmark.circle.fill" size={32} tintColor={Palette.sky} accessibilityLabel={t('today.done', {}, 'Done today')} />
              ) : (
                <Button compact title={t('today.add', {}, 'Light it up')} onPress={() => router.push({ pathname: '/checkin/[id]', params: { id: item.id } })} />
              )}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Palette.bg },
  content: { padding: Spacing.four, gap: Spacing.three },
  head: { gap: Spacing.one, marginBottom: Spacing.two },
  center: { alignItems: 'center', gap: Spacing.three },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.lg,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.line,
  },
  day: { width: 56, height: 56, borderRadius: Radius.md, backgroundColor: Palette.violet, alignItems: 'center', justifyContent: 'center' },
  dayLabel: { color: Palette.onViolet, fontWeight: 800, letterSpacing: 1, ...display(10) },
  dayNumber: { color: Palette.onViolet, fontWeight: 900, ...display(22) },
  body: { flex: 1, gap: 2 },
  streak: { color: Palette.lavender },
});
