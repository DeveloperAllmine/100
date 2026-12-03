import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Palette, Radius, Spacing } from '@/constants/theme';

import { ThemedText } from './themed-text';

/** Alttan çıkan uygulama içi soru kartı; sistem uyarısının yerine. Eylemler `children` olarak verilir. */
export function Sheet({ visible, onClose, emoji, title, body, children }: { visible: boolean; onClose: () => void; emoji?: string; title: string; body?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      {visible ? (
        <Animated.View entering={SlideInDown.duration(320).easing(Easing.out(Easing.cubic))} style={[styles.card, { paddingBottom: insets.bottom + Spacing.three }]} accessibilityViewIsModal>
          <View style={styles.grabber} />
          {emoji ? (
            <Animated.View entering={FadeIn.delay(150)} style={styles.badge}>
              <Text style={styles.emoji}>{emoji}</Text>
            </Animated.View>
          ) : null}
          <ThemedText type="subtitle" style={styles.center} accessibilityRole="header">
            {title}
          </ThemedText>
          {body ? (
            <ThemedText themeColor="textSecondary" style={styles.center}>
              {body}
            </ThemedText>
          ) : null}
          <View style={styles.actions}>{children}</View>
        </Animated.View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(3, 3, 8, 0.7)' },
  card: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    borderTopLeftRadius: Radius.lg * 1.5,
    borderTopRightRadius: Radius.lg * 1.5,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.line,
    boxShadow: '0 -12px 48px rgba(124, 77, 255, 0.25)',
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Palette.line, marginBottom: Spacing.two },
  badge: {
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(124, 77, 255, 0.18)',
    boxShadow: '0 0 32px rgba(124, 77, 255, 0.55)',
  },
  emoji: { fontSize: 36 },
  center: { textAlign: 'center' },
  actions: { gap: Spacing.two, marginTop: Spacing.two },
});
