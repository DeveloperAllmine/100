import { useTranslationOTA } from 'localizator-sdk/react-native';
import { use, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, TextFont } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { setUsername } from '@/lib/api';
import { UsernameChosenContext } from '@/lib/auth';

/** API'deki kuralın aynısı; kontrol sunucuda da yapılır. */
const USERNAME = /^[a-z0-9_.]{3,20}$/;

export default function UsernameScreen() {
  const { t } = useTranslationOTA();
  const theme = useTheme();
  const chosen = use(UsernameChosenContext);
  const [username, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = username.trim().toLowerCase();

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (await setUsername(value)) chosen();
      else setError(t('username.taken', {}, 'That username is taken.'));
    } catch {
      setError(t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.fill}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.content}>
          <ThemedText type="title">{t('username.title', {}, 'Choose a username')}</ThemedText>
          <ThemedText themeColor="textSecondary">{t('username.subtitle', {}, 'This is how people find and follow you.')}</ThemedText>
          <TextInput
            accessibilityLabel={t('username.placeholder', {}, 'username')}
            placeholder={t('username.placeholder', {}, 'username')}
            placeholderTextColor={theme.textSecondary}
            value={username}
            onChangeText={setValue}
            onSubmitEditing={USERNAME.test(value) ? save : undefined}
            textContentType="username"
            autoComplete="username-new"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={20}
            autoFocus
            style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
          />
          <ThemedText type="small" themeColor="textSecondary">
            {t('username.rules', {}, '3–20 characters: letters, numbers, _ and .')}
          </ThemedText>
          <Button title={t('username.save', {}, 'Continue')} onPress={save} loading={busy} disabled={!USERNAME.test(value)} />
          {error ? (
            <ThemedText type="small" accessibilityRole="alert" style={styles.error}>
              {error}
            </ThemedText>
          ) : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  input: {
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
    fontFamily: TextFont,
  },
  error: { color: '#D93025' },
});
