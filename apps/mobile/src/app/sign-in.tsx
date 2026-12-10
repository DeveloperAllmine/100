import * as Crypto from 'expo-crypto';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing, TextFont } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { auth } from '@/lib/auth';
import { AuthError } from '@/lib/multi-auth';

export default function SignInScreen() {
  const { t } = useTranslationOTA();
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      // Platformun mesajı kullanıcıya gösterilecek biçimde gelir (yanlış kod, çok fazla deneme…).
      setError(e instanceof AuthError ? e.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      const address = email.trim();
      try {
        await auth.sendEmailCode(address);
      } catch (e) {
        // Platform kodu yalnızca kayıtlı hesaplara yollar. Kullanıcı şifre görmesin diye hesap, kimsenin
        // bilmediği rastgele bir şifreyle açılır; giriş hep kodla yapılır.
        if (!(e instanceof AuthError) || e.code !== 'USER_NOT_FOUND') throw e;
        await auth.register({ email: address, password: Crypto.randomUUID() });
        await auth.sendEmailCode(address);
      }
      setCodeSent(true);
    });

  const verify = () =>
    run(async () => {
      const result = await auth.signInWithEmailCode({ email: email.trim(), code: code.trim() });
      // shortcut: 2FA açık hesaplar desteklenmiyor (uygulamada 2FA açma ekranı yok); eklenince verifyTwoFactor adımı gerekir.
      if (result.status !== 'signed_in') setError(t('common.error'));
    });

  const changeEmail = () => {
    setCodeSent(false);
    setCode('');
    setError(null);
  };

  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }];

  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView style={styles.fill}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.content}>
          <ThemedText type="title">{t('signIn.title')}</ThemedText>
          <ThemedText themeColor="textSecondary">{t('signIn.subtitle')}</ThemedText>

          {codeSent ? (
            <>
              <ThemedText type="small">{t('signIn.codeSent', { email: email.trim() })}</ThemedText>
              <TextInput
                // RN Fabric, iOS: dokunma sayacı takılınca odaktaki TextInput responder'ı tutar ve dışarıya ilk dokunuşu yutar; bırakmasına izin ver.
                rejectResponderTermination={false}
                accessibilityLabel={t('signIn.code')}
                placeholder={t('signIn.code')}
                placeholderTextColor={theme.textSecondary}
                value={code}
                onChangeText={setCode}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                style={inputStyle}
              />
              <Button title={t('signIn.verify')} onPress={verify} loading={busy} disabled={code.trim().length < 6} />
              <Pressable accessibilityRole="button" onPress={sendCode} disabled={busy}>
                <ThemedText type="linkPrimary">{t('signIn.resend', {}, 'Send a new code')}</ThemedText>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={changeEmail}>
                <ThemedText type="linkPrimary">{t('signIn.changeEmail')}</ThemedText>
              </Pressable>
            </>
          ) : (
            <>
              <TextInput
                // RN Fabric, iOS: dokunma sayacı takılınca odaktaki TextInput responder'ı tutar ve dışarıya ilk dokunuşu yutar; bırakmasına izin ver.
                rejectResponderTermination={false}
                accessibilityLabel={t('signIn.email')}
                placeholder={t('signIn.email')}
                placeholderTextColor={theme.textSecondary}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect={false}
                style={inputStyle}
              />
              <Button title={t('signIn.sendCode')} onPress={sendCode} loading={busy} disabled={!email.includes('@')} />
            </>
          )}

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
  content: { flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  input: { minHeight: 52, borderRadius: 16, paddingHorizontal: Spacing.three, fontSize: 16, fontFamily: TextFont },
  error: { color: '#D93025' },
});
