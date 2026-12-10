import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useTranslationOTA } from 'localizator-sdk/react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Palette, Radius, Spacing, text } from '@/constants/theme';
import { addComment, COMMENT_MAX, getComments, type Comment } from '@/lib/api';

import { Avatar } from './avatar';
import { timeAgo } from './streak-post';
import { ThemedText } from './themed-text';

/** Bir fotoğrafın yorumları ve yorum yazma; `photoId` null iken kapalı. */
export function CommentsSheet({ photoId, onClose, onAdded }: { photoId: string | null; onClose: () => void; onAdded?: (photoId: string) => void }) {
  return (
    <Modal visible={photoId !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {photoId ? <Thread key={photoId} photoId={photoId} onClose={onClose} onAdded={onAdded} /> : null}
    </Modal>
  );
}

function Thread({ photoId, onClose, onAdded }: { photoId: string; onClose: () => void; onAdded?: (photoId: string) => void }) {
  const { t } = useTranslationOTA();
  const insets = useSafeAreaInsets();
  /** undefined = yükleniyor */
  const [comments, setComments] = useState<Comment[] | undefined>(undefined);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  /** Klavye açıkken alttaki güvenli alan boşluğu gerekmez. */
  const [focused, setFocused] = useState(false);
  const body = draft.trim();

  useEffect(() => {
    getComments(photoId).then(setComments, () => {
      Alert.alert(t('common.error'));
      onClose();
    });
    // Yalnızca fotoğraf değişince yüklenir; t ve onClose her çizimde yenilenir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoId]);

  const submit = async () => {
    if (!body || sending) return;
    setSending(true);
    try {
      const comment = await addComment(photoId, body);
      setComments((current) => [...(current ?? []), comment]);
      setDraft('');
      onAdded?.(photoId);
    } catch {
      // Taslak yerinde kalır; yeniden gönderilebilir.
      Alert.alert(t('common.error'));
    } finally {
      setSending(false);
    }
  };

  const openUser = (id: string) => {
    onClose();
    router.push({ pathname: '/user/[id]', params: { id } });
  };

  return (
    // pageSheet ekranın tepesinden durum çubuğu kadar aşağıda başlar; KeyboardAvoidingView bunu bilmez, fark elle verilir.
    <KeyboardAvoidingView style={styles.fill} behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top}>
      <View style={styles.header}>
        <ThemedText type="smallBold" accessibilityRole="header">
          {t('comments.title', {}, 'Comments')}
        </ThemedText>
        <Pressable accessibilityRole="button" accessibilityLabel={t('comments.close', {}, 'Close')} onPress={onClose} hitSlop={12} style={styles.close}>
          <SymbolView name="xmark" size={16} tintColor={Palette.inkMuted} />
        </Pressable>
      </View>
      {comments === undefined ? (
        <ActivityIndicator color={Palette.lavender} style={styles.fill} />
      ) : (
        <FlatList
          style={styles.fill}
          data={comments}
          keyExtractor={(comment) => comment.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              {t('comments.empty', {}, 'No comments yet. Say something.')}
            </ThemedText>
          }
          renderItem={({ item }) => (
            <View style={styles.row}>
              <Pressable accessibilityRole="link" onPress={() => openUser(item.userId)}>
                <Avatar name={item.name} url={item.avatarUrl} size={36} />
              </Pressable>
              <View style={styles.fill}>
                <ThemedText type="small" themeColor="textSecondary" onPress={() => openUser(item.userId)}>
                  @{item.name} · {timeAgo(item.createdAt, t)}
                </ThemedText>
                <ThemedText>{item.body}</ThemedText>
              </View>
            </View>
          )}
        />
      )}
      <View style={[styles.compose, { paddingBottom: (focused ? 0 : insets.bottom) + Spacing.two }]}>
        <TextInput
          // RN Fabric, iOS: dokunma sayacı takılınca odaktaki TextInput responder'ı tutar ve dışarıya ilk dokunuşu yutar; bırakmasına izin ver.
          rejectResponderTermination={false}
          accessibilityLabel={t('comments.placeholder', {}, 'Add a comment')}
          placeholder={t('comments.placeholder', {}, 'Add a comment')}
          placeholderTextColor={Palette.inkMuted}
          value={draft}
          onChangeText={setDraft}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxLength={COMMENT_MAX}
          multiline
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('comments.send', {}, 'Send')}
          accessibilityState={{ disabled: !body || sending }}
          disabled={!body || sending}
          onPress={() => void submit()}
          hitSlop={8}>
          {sending ? <ActivityIndicator color={Palette.lavender} /> : <SymbolView name="arrow.up.circle.fill" size={34} tintColor={body ? Palette.lavender : Palette.line} />}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: Palette.bg },
  header: { alignItems: 'center', justifyContent: 'center', padding: Spacing.three, borderBottomWidth: 1, borderBottomColor: Palette.line, backgroundColor: Palette.bg },
  close: { position: 'absolute', right: Spacing.three },
  list: { padding: Spacing.three, gap: Spacing.three, flexGrow: 1 },
  empty: { textAlign: 'center', marginTop: Spacing.five },
  row: { flexDirection: 'row', gap: Spacing.two },
  compose: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    borderTopWidth: 1,
    borderTopColor: Palette.line,
    backgroundColor: Palette.bg,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.line,
    backgroundColor: Palette.surface,
    color: Palette.ink,
    ...text(16),
  },
});
