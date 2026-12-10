import { router } from 'expo-router';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { TAB_BAR_HEIGHT } from '@/components/glass-tab-bar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, TextFont } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { createChallenge } from '@/lib/api';

/** API'deki sınırların aynısı */
const TITLE_MAX = 60;
const DESCRIPTION_MAX = 500;

export default function NewChallengeScreen() {
  const { t } = useTranslationOTA();
  const theme = useTheme();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setPrivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const challenge = await createChallenge(title.trim(), description.trim(), isPrivate ? 'private' : 'public');
      // Sekme açık kalır: form bir sonraki challenge için boşalır.
      setTitle('');
      setDescription('');
      setPrivate(false);
      router.push({ pathname: '/challenge/[id]', params: { id: challenge.id } });
    } catch {
      setError(t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }];

  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.fill} edges={['top']}>
        {/* Klavye açıkken "Create" düğmesine kaydırılarak ulaşılır; iOS klavye boşluğunu kendisi ekler. */}
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets>
          <ThemedText type="subtitle">{t('challenge.new.title', {}, 'New challenge')}</ThemedText>
          <ThemedText themeColor="textSecondary">
            {t('challenge.new.subtitle', {}, 'One photo a day, for 100 days. Others can join and start from their own day 1.')}
          </ThemedText>
          <TextInput
            // RN Fabric, iOS: dokunma sayacı takılınca odaktaki TextInput responder'ı tutar ve dışarıya ilk dokunuşu yutar; bırakmasına izin ver.
            rejectResponderTermination={false}
            accessibilityLabel={t('challenge.new.name', {}, 'Name')}
            placeholder={t('challenge.new.name', {}, 'Name')}
            placeholderTextColor={theme.textSecondary}
            value={title}
            onChangeText={setTitle}
            maxLength={TITLE_MAX}
            style={inputStyle}
          />
          <TextInput
            // RN Fabric, iOS: dokunma sayacı takılınca odaktaki TextInput responder'ı tutar ve dışarıya ilk dokunuşu yutar; bırakmasına izin ver.
            rejectResponderTermination={false}
            accessibilityLabel={t('challenge.new.description', {}, 'What is it about? (optional)')}
            placeholder={t('challenge.new.description', {}, 'What is it about? (optional)')}
            placeholderTextColor={theme.textSecondary}
            value={description}
            onChangeText={setDescription}
            maxLength={DESCRIPTION_MAX}
            multiline
            style={[inputStyle, styles.multiline]}
          />
          <View style={styles.toggle}>
            <View style={styles.fill}>
              <ThemedText type="smallBold">{t('challenge.new.private', {}, 'Private')}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {t('challenge.new.privateHint', {}, 'People need your approval to join. Only members see the photos.')}
              </ThemedText>
            </View>
            <Switch value={isPrivate} onValueChange={setPrivate} accessibilityLabel={t('challenge.new.private', {}, 'Private')} />
          </View>
          <Button title={t('challenge.new.create', {}, 'Create')} onPress={() => void create()} loading={busy} disabled={!title.trim()} />
          {error ? (
            <ThemedText type="small" accessibilityRole="alert" style={styles.error}>
              {error}
            </ThemedText>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, padding: Spacing.four, paddingBottom: TAB_BAR_HEIGHT + Spacing.six, gap: Spacing.three },
  input: { minHeight: 52, borderRadius: 16, paddingHorizontal: Spacing.three, fontSize: 16, fontFamily: TextFont },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  multiline: { minHeight: 104, paddingTop: Spacing.three, textAlignVertical: 'top' },
  error: { color: '#D93025' },
});
