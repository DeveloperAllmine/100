import { useTranslationOTA } from 'localizator-sdk/react-native';
import { use, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, TextFont } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { setAvatar, setUsername } from '@/lib/api';
import { UsernameChosenContext } from '@/lib/auth';
import { pickAvatar } from '@/lib/photo';

/** API'deki kuralın aynısı; kontrol sunucuda da yapılır. */
const USERNAME = /^[a-z0-9_.]{3,20}$/;

export default function UsernameScreen() {
  const { t } = useTranslationOTA();
  const theme = useTheme();
  const chosen = use(UsernameChosenContext);
  const [username, setValue] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = username.trim().toLowerCase();

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!(await setUsername(value))) return setError(t('username.taken', {}, 'That username is taken.'));
      // Fotoğraf yüklenemezse ad yine kayıtlı: uygulama açılır, fotoğraf profilden eklenir.
      if (photo) await setAvatar(photo).catch(() => {});
      chosen();
    } catch {
      setError(t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.fill}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
          {/* Klavye açıkken içerik sığmazsa kaydırılır; düğme klavyenin altında kalmaz. */}
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('username.photo', {}, 'Add a profile photo')}
              onPress={async () => setPhoto((await pickAvatar()) ?? photo)}
              disabled={busy}
              style={styles.photo}>
              <Avatar name={value || '?'} url={photo} size={72} />
              <ThemedText type="small" themeColor="textSecondary">
                {t('username.photo', {}, 'Add a profile photo')}
              </ThemedText>
            </Pressable>
            <ThemedText type="title">{t('username.title', {}, 'Choose a username')}</ThemedText>
            <ThemedText themeColor="textSecondary">{t('username.subtitle', {}, 'This is how people find and follow you.')}</ThemedText>
            <TextInput
              // RN Fabric, iOS: dokunma sayacı takılınca odaktaki TextInput responder'ı tutar ve dışarıya ilk dokunuşu yutar; bırakmasına izin ver.
              rejectResponderTermination={false}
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
            {/* Hata kuralların yerinde, alanın hemen altında: düğmenin altında klavye örtüyordu. */}
            {error ? (
              <ThemedText type="small" accessibilityRole="alert" style={styles.error}>
                {error}
              </ThemedText>
            ) : (
              <ThemedText type="small" themeColor="textSecondary">
                {t('username.rules', {}, '3–20 characters: letters, numbers, _ and .')}
              </ThemedText>
            )}
            <Button title={t('username.save', {}, 'Continue')} onPress={save} loading={busy} disabled={!USERNAME.test(value)} />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  photo: { alignSelf: 'center', alignItems: 'center', gap: Spacing.two },
  input: {
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
    fontFamily: TextFont,
  },
  error: { color: '#D93025' },
});
